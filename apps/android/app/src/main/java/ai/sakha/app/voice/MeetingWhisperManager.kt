package ai.sakha.app.voice

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject

/** One line of a live meeting-whisper session, for an on-screen transcript if one is ever built. */
enum class MeetingWhisperEntryKind { Transcript, Translation, Reply, Reminder }

data class MeetingWhisperEntry(
  val kind: MeetingWhisperEntryKind,
  val text: String,
)

/**
 * Captures mic audio into meeting-intel's real-time whisper session (server-side logic in
 * extensions/meeting-intel/src/whisper-session.ts): continuous listening started/stopped by
 * "Sakha, start/stop listening" (routed here from VoiceWakeManager via NodeRuntime), reacting to
 * "Sakha, ..." commands and known-person reminders heard mid-conversation by speaking them back.
 * Near-identical skeleton to MeetingRecordingManager (same capture primitive, same reasons for
 * not reusing MicCaptureManager's turn-taking state machine) - the two differ only in which
 * gateway session RPCs they call and how they react to push events (translate-and-display vs.
 * speak-a-reply/reminder aloud).
 */
internal class MeetingWhisperManager(
  private val context: Context,
  private val scope: CoroutineScope,
  private val createSession: suspend () -> String,
  private val appendAudio: suspend (
    sessionId: String,
    audio: ByteArray,
    onError: (String) -> Unit,
  ) -> Unit,
  private val closeSession: suspend (sessionId: String) -> Unit,
  private val speakReply: suspend (String) -> Unit,
) {
  companion object {
    // 24kHz PCM16, matching whisper-session.ts's audioFormat: "pcm16" server config - unlike
    // MeetingRecordingManager's 8kHz mu-law path, which stays on telephony-quality audio. Frames
    // are sent as raw PCM16 (no pcm16ToPcmu conversion) for measurably better multilingual
    // transcription of the live conversation.
    private const val sampleRateHz = 24_000
    private const val frameMs = 100
    private const val tag = "MeetingWhisper"
  }

  private var audioSession: AndroidAudioInputSession? = null
  private var captureJob: Job? = null
  private var appendJob: Job? = null
  private var activeSessionId: String? = null

  // Serial TTS queue for translation events: each translation suspends until spoken before the
  // next starts, preventing speakAssistantReply's cancelActivePlayback() from silently discarding
  // in-progress sentences when a new translation arrives seconds later. Unbounded (unlike an
  // earlier bounded/DROP_OLDEST version): the owner needs every sentence spoken in order, even if
  // TTS falls behind live speech - dropping older sentences was worse than a growing backlog.
  // Reply and reminder events bypass this queue (scope.launch { speakReply }) so they cancel and
  // interrupt any in-progress translation immediately - intentional priority ordering.
  private var translationQueue: Channel<String>? = null
  private var translationSpeakerJob: Job? = null

  private val _isListening = MutableStateFlow(false)
  val isListening: StateFlow<Boolean> = _isListening

  private val _transcript = MutableStateFlow<List<MeetingWhisperEntry>>(emptyList())
  val transcript: StateFlow<List<MeetingWhisperEntry>> = _transcript

  private val _statusText = MutableStateFlow<String?>(null)
  val statusText: StateFlow<String?> = _statusText

  fun hasMicPermission(): Boolean =
    ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

  private fun startTranslationSpeaker() {
    val queue = Channel<String>(capacity = Channel.UNLIMITED)
    translationQueue = queue
    translationSpeakerJob = scope.launch {
      for (text in queue) {
        try { speakReply(text) } catch (e: Throwable) { if (e is CancellationException) throw e }
      }
    }
  }

  private fun stopTranslationSpeaker() {
    translationSpeakerJob?.cancel()
    translationSpeakerJob = null
    translationQueue?.close()
    translationQueue = null
  }

  fun startListening() {
    Log.d(tag, "startListening() called, isListening=${_isListening.value}, hasMicPermission=${hasMicPermission()}")
    if (_isListening.value) return
    if (!hasMicPermission()) {
      Log.w(tag, "startListening() aborted: no mic permission")
      _statusText.value = "Microphone permission required"
      return
    }
    _isListening.value = true
    _transcript.value = emptyList()
    _statusText.value = "Connecting…"
    startTranslationSpeaker()

    captureJob =
      scope.launch(Dispatchers.IO) {
        try {
          Log.d(tag, "calling createSession()")
          val sessionId = createSession()
          Log.d(tag, "createSession() returned sessionId=$sessionId")
          activeSessionId = sessionId

          val frameBytes = sampleRateHz * 2 * frameMs / 1000
          val session = AndroidAudioInputSession.open(context, sampleRateHz, frameBytes)
          audioSession = session
          session.startRecording()
          withContext(Dispatchers.Main) { _statusText.value = "Listening…" }

          val audioFrames = Channel<ByteArray>(capacity = 8, onBufferOverflow = BufferOverflow.DROP_OLDEST)
          appendJob =
            scope.launch(Dispatchers.IO) {
              for (frame in audioFrames) {
                if (activeSessionId != sessionId) continue
                try {
                  appendAudio(sessionId, frame) { message ->
                    // A gateway restart wipes its in-memory session map, but this loop had no way
                    // to notice - observed live as an endless "session not found" append flood
                    // that silently updated a status string nobody reads instead of ending the
                    // (already-dead) session. Abandon it the moment the server confirms it's gone.
                    abandonSession(sessionId, message)
                  }
                } catch (err: Throwable) {
                  if (err is CancellationException) throw err
                  abandonSession(sessionId, err.message ?: err::class.simpleName ?: "append failed")
                }
              }
            }

          val buffer = ByteArray(frameBytes)
          while (isActive && activeSessionId == sessionId) {
            val read = session.read(buffer, 0, buffer.size)
            if (read > 0) {
              audioFrames.trySend(buffer.copyOf(read))
            }
          }
        } catch (err: Throwable) {
          Log.e(tag, "startListening() failed: ${err.message}", err)
          if (err is CancellationException) throw err
          withContext(Dispatchers.Main) {
            _statusText.value = "Failed to start: ${err.message ?: err::class.simpleName}"
            _isListening.value = false
          }
          activeSessionId = null
        }
      }
  }

  /** Tears down a session the server has already discarded (e.g. after a gateway restart) -
   * unlike stopListening(), never calls closeSession since that RPC would just fail again. */
  private fun abandonSession(
    sessionId: String,
    reason: String,
  ) {
    if (activeSessionId != sessionId) return
    Log.w(tag, "abandoning session $sessionId: $reason")
    activeSessionId = null
    captureJob?.cancel()
    appendJob?.cancel()
    audioSession?.close()
    audioSession = null
    stopTranslationSpeaker()
    scope.launch(Dispatchers.Main) {
      _isListening.value = false
      _statusText.value = "Error: $reason"
    }
  }

  fun stopListening() {
    if (!_isListening.value) return
    val sessionId = activeSessionId
    activeSessionId = null
    _isListening.value = false
    captureJob?.cancel()
    appendJob?.cancel()
    audioSession?.close()
    audioSession = null
    stopTranslationSpeaker()

    if (sessionId == null) {
      _statusText.value = null
      return
    }
    _statusText.value = "Saving…"
    scope.launch(Dispatchers.IO) {
      try {
        closeSession(sessionId)
        withContext(Dispatchers.Main) { _statusText.value = "Saved" }
      } catch (err: Throwable) {
        if (err is CancellationException) throw err
        withContext(Dispatchers.Main) {
          _statusText.value = "Save failed: ${err.message ?: err::class.simpleName}"
        }
      }
    }
  }

  /** Filters gateway push events for this session's meeting-intel.whisper.event stream. */
  fun handleGatewayEvent(
    event: String,
    payloadJson: String?,
  ) {
    // "plugin."-prefixed to match whisper-session.ts's WHISPER_EVENT - see that file's comment
    // for why (gateway broadcast scope guard silently drops non-"plugin."-prefixed custom events).
    if (event != "plugin.meeting-intel.whisper.event" || payloadJson == null) return
    val obj = runCatching { Json.parseToJsonElement(payloadJson).jsonObject }.getOrNull() ?: return
    val sessionId = (obj["sessionId"] as? JsonPrimitive)?.contentOrNull
    Log.d(tag, "handleGatewayEvent payload=$payloadJson activeSessionId=$activeSessionId")
    if (sessionId == null || sessionId != activeSessionId) return
    val text = (obj["text"] as? JsonPrimitive)?.contentOrNull
    when ((obj["kind"] as? JsonPrimitive)?.contentOrNull) {
      "transcript" -> {
        if (text == null) return
        _transcript.value = _transcript.value + MeetingWhisperEntry(MeetingWhisperEntryKind.Transcript, text)
      }
      "translation" -> {
        // Spoken aloud like a live interpreter: the other participant's own language stays in the
        // on-screen transcript above (via the sibling "transcript" event for the same segment),
        // this is the English rendering the owner actually needs to hear through the earpiece.
        // Queued (not scope.launch) so translations play sequentially without each new one
        // cancelling the previous - the queue's DROP_OLDEST cap prevents runaway backlog.
        if (text == null) return
        _transcript.value = _transcript.value + MeetingWhisperEntry(MeetingWhisperEntryKind.Translation, text)
        translationQueue?.trySend(text)
      }
      "reply" -> {
        if (text == null) return
        _transcript.value = _transcript.value + MeetingWhisperEntry(MeetingWhisperEntryKind.Reply, text)
        scope.launch { speakReply(text) }
      }
      "reminder" -> {
        if (text == null) return
        _transcript.value = _transcript.value + MeetingWhisperEntry(MeetingWhisperEntryKind.Reminder, text)
        scope.launch { speakReply(text) }
      }
      "stop" -> {
        // Server-side detected "Sakha, stop listening" in the live transcript - the client's own
        // VoiceWakeManager can't hear it directly since it pauses itself while this session owns
        // the mic, so this event is the only way an in-progress session actually ends by voice.
        stopListening()
      }
      "error" -> {
        val message = (obj["message"] as? JsonPrimitive)?.contentOrNull ?: return
        _statusText.value = "Error: $message"
      }
    }
  }
}
