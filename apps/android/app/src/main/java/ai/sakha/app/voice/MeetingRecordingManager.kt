package ai.sakha.app.voice

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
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

/** One live-translation transcript/translation line for the meeting recording UI. */
enum class MeetingTranscriptKind { Transcript, Translation }

data class MeetingTranscriptEntry(
  val kind: MeetingTranscriptKind,
  val text: String,
)

/**
 * Captures mic audio into meeting-intel's live translation session (Phase 3). Deliberately a
 * separate, simpler manager from MicCaptureManager rather than reusing it directly: MicCapture's
 * internal state machine is built around per-utterance chat.send + TTS-pause/resume turn-taking,
 * which doesn't fit a continuous, open-ended meeting feed. Both share the same underlying
 * capture primitive (AndroidAudioInputSession) and PCMU encoder (PcmuCodec.kt).
 */
internal class MeetingRecordingManager(
  private val context: Context,
  private val scope: CoroutineScope,
  private val createSession: suspend (targetLanguage: String?) -> String,
  private val appendAudio: suspend (
    sessionId: String,
    audio: ByteArray,
    onError: (String) -> Unit,
  ) -> Unit,
  private val closeSession: suspend (
    sessionId: String,
    personName: String?,
    discussionDate: String?,
  ) -> Unit,
) {
  companion object {
    private const val sampleRateHz = 8_000
    private const val frameMs = 100
  }

  private var audioSession: AndroidAudioInputSession? = null
  private var captureJob: Job? = null
  private var appendJob: Job? = null
  private var activeSessionId: String? = null

  private val _isRecording = MutableStateFlow(false)
  val isRecording: StateFlow<Boolean> = _isRecording

  private val _transcript = MutableStateFlow<List<MeetingTranscriptEntry>>(emptyList())
  val transcript: StateFlow<List<MeetingTranscriptEntry>> = _transcript

  private val _statusText = MutableStateFlow<String?>(null)
  val statusText: StateFlow<String?> = _statusText

  fun hasMicPermission(): Boolean =
    ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

  fun startRecording(targetLanguage: String? = null) {
    if (_isRecording.value) return
    if (!hasMicPermission()) {
      _statusText.value = "Microphone permission required"
      return
    }
    _isRecording.value = true
    _transcript.value = emptyList()
    _statusText.value = "Connecting…"

    captureJob =
      scope.launch(Dispatchers.IO) {
        try {
          val sessionId = createSession(targetLanguage)
          activeSessionId = sessionId

          val frameBytes = sampleRateHz * 2 * frameMs / 1000
          val session = AndroidAudioInputSession.open(context, sampleRateHz, frameBytes)
          audioSession = session
          session.startRecording()
          withContext(Dispatchers.Main) { _statusText.value = "Recording…" }

          val audioFrames = Channel<ByteArray>(capacity = 8, onBufferOverflow = BufferOverflow.DROP_OLDEST)
          appendJob =
            scope.launch(Dispatchers.IO) {
              for (frame in audioFrames) {
                if (activeSessionId != sessionId) continue
                try {
                  appendAudio(sessionId, pcm16ToPcmu(frame)) { message ->
                    scope.launch(Dispatchers.Main) { _statusText.value = "Error: $message" }
                  }
                } catch (err: Throwable) {
                  if (err is CancellationException) throw err
                  scope.launch(Dispatchers.Main) {
                    _statusText.value = "Error: ${err.message ?: err::class.simpleName}"
                  }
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
          if (err is CancellationException) throw err
          withContext(Dispatchers.Main) {
            _statusText.value = "Failed to start: ${err.message ?: err::class.simpleName}"
            _isRecording.value = false
          }
          activeSessionId = null
        }
      }
  }

  fun stopRecording(
    personName: String? = null,
    discussionDate: String? = null,
  ) {
    if (!_isRecording.value) return
    val sessionId = activeSessionId
    activeSessionId = null
    _isRecording.value = false
    captureJob?.cancel()
    appendJob?.cancel()
    audioSession?.close()
    audioSession = null

    if (sessionId == null) {
      _statusText.value = null
      return
    }
    _statusText.value = "Saving…"
    scope.launch(Dispatchers.IO) {
      try {
        closeSession(sessionId, personName, discussionDate)
        withContext(Dispatchers.Main) { _statusText.value = "Saved" }
      } catch (err: Throwable) {
        if (err is CancellationException) throw err
        withContext(Dispatchers.Main) {
          _statusText.value = "Save failed: ${err.message ?: err::class.simpleName}"
        }
      }
    }
  }

  /** Filters gateway push events for this session's meeting-intel.translation.event stream. */
  fun handleGatewayEvent(
    event: String,
    payloadJson: String?,
  ) {
    // "plugin."-prefixed to match translation-session.ts's TRANSLATION_EVENT - see that file's
    // comment for why (gateway broadcast scope guard silently drops non-"plugin."-prefixed events).
    if (event != "plugin.meeting-intel.translation.event" || payloadJson == null) return
    val obj = runCatching { Json.parseToJsonElement(payloadJson).jsonObject }.getOrNull() ?: return
    val sessionId = (obj["sessionId"] as? JsonPrimitive)?.contentOrNull
    if (sessionId == null || sessionId != activeSessionId) return
    when ((obj["kind"] as? JsonPrimitive)?.contentOrNull) {
      "transcript" -> {
        val text = (obj["text"] as? JsonPrimitive)?.contentOrNull ?: return
        _transcript.value = _transcript.value + MeetingTranscriptEntry(MeetingTranscriptKind.Transcript, text)
      }
      "translation" -> {
        val text = (obj["text"] as? JsonPrimitive)?.contentOrNull ?: return
        _transcript.value = _transcript.value + MeetingTranscriptEntry(MeetingTranscriptKind.Translation, text)
      }
      "error" -> {
        val message = (obj["message"] as? JsonPrimitive)?.contentOrNull ?: return
        _statusText.value = "Error: $message"
      }
    }
  }
}
