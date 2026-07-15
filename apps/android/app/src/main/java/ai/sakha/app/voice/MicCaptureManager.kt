package ai.sakha.app.voice

import ai.sakha.app.gateway.ChatSendAck
import android.Manifest
import android.annotation.SuppressLint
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.util.UUID
import kotlin.coroutines.coroutineContext

/**
 * UI transcript role emitted by microphone capture and assistant streaming.
 */
enum class VoiceConversationRole {
  User,
  Assistant,
}

/** UI transcript entry retained for recent voice turns. */
data class VoiceConversationEntry(
  val id: String,
  val role: VoiceConversationRole,
  val text: String,
  val isStreaming: Boolean = false,
)

/** Coordinates live mic transcription, queued sends, and assistant audio replies. */
internal class MicCaptureManager(
  private val context: Context,
  private val scope: CoroutineScope,
  private val createTranscriptionSession: suspend () -> String,
  private val appendTranscriptionAudio: suspend (
    sessionId: String,
    audio: ByteArray,
    onError: (String) -> Unit,
  ) -> Unit,
  private val closeTranscriptionSession: suspend (sessionId: String) -> Unit,
  /**
   * Send [message] to the gateway and return the full chat.send ACK.
   * [onRunIdKnown] is called with the idempotency key *before* the network
   * round-trip so [pendingRunId] is set before any chat events can arrive.
   */
  private val sendToGateway: suspend (message: String, onRunIdKnown: (String) -> Unit) -> ChatSendAck,
  private val refreshAfterTerminalSuccess: suspend () -> Unit = {},
  private val speakAssistantReply: suspend (String) -> Unit = {},
) {
  companion object {
    private const val tag = "MicCapture"
    private const val transcriptionSampleRateHz = 8_000
    private const val transcriptionAudioFrameMs = 100
    private const val transcriptIdleFlushMs = 3_500L
    private const val maxConversationEntries = 40
    private const val pendingRunTimeoutMs = 45_000L
  }

  private val json = Json { ignoreUnknownKeys = true }

  private val _micEnabled = MutableStateFlow(false)
  val micEnabled: StateFlow<Boolean> = _micEnabled

  private val _micCooldown = MutableStateFlow(false)
  val micCooldown: StateFlow<Boolean> = _micCooldown

  private val _isListening = MutableStateFlow(false)
  val isListening: StateFlow<Boolean> = _isListening

  private val _statusText = MutableStateFlow("Mic off")
  val statusText: StateFlow<String> = _statusText

  private val _liveTranscript = MutableStateFlow<String?>(null)
  val liveTranscript: StateFlow<String?> = _liveTranscript

  private val _queuedMessages = MutableStateFlow<List<String>>(emptyList())
  val queuedMessages: StateFlow<List<String>> = _queuedMessages

  private val _conversation = MutableStateFlow<List<VoiceConversationEntry>>(emptyList())
  val conversation: StateFlow<List<VoiceConversationEntry>> = _conversation

  private val _inputLevel = MutableStateFlow(0f)
  val inputLevel: StateFlow<Float> = _inputLevel

  private val _isSending = MutableStateFlow(false)
  val isSending: StateFlow<Boolean> = _isSending

  private val messageQueue = ArrayDeque<String>()
  private val messageQueueLock = Any()
  private var flushedPartialTranscript: String? = null

  // Correlates chat events with the idempotency key generated before sendChat returns.
  private var pendingRunId: String? = null
  private var pendingAssistantEntryId: String? = null
  private var gatewayConnected = false

  @Volatile private var transcriptionSessionId: String? = null
  private var transcriptionStartJob: Job? = null
  private var transcriptionCaptureJob: Job? = null
  private var transcriptionAppendJob: Job? = null
  private var transcriptionDrainJob: Job? = null
  private var transcriptFlushJob: Job? = null
  private var pendingRunTimeoutJob: Job? = null
  private var stopRequested = false
  private val ttsPauseLock = Any()
  private var ttsPauseDepth = 0
  private var resumeMicAfterTts = false

  private fun enqueueMessage(message: String) {
    synchronized(messageQueueLock) {
      messageQueue.addLast(message)
    }
  }

  private fun snapshotMessageQueue(): List<String> =
    synchronized(messageQueueLock) {
      messageQueue.toList()
    }

  private fun hasQueuedMessages(): Boolean =
    synchronized(messageQueueLock) {
      messageQueue.isNotEmpty()
    }

  private fun firstQueuedMessage(): String? =
    synchronized(messageQueueLock) {
      messageQueue.firstOrNull()
    }

  private fun removeFirstQueuedMessage(): String? =
    synchronized(messageQueueLock) {
      if (messageQueue.isEmpty()) null else messageQueue.removeFirst()
    }

  private fun queuedMessageCount(): Int =
    synchronized(messageQueueLock) {
      messageQueue.size
    }

  /**
   * Feeds already-transcribed text (e.g. a wake-word-extracted voice command) through the same
   * queue/send/speak pipeline manual dictation uses, without requiring this manager's own mic
   * capture to be enabled - lets a separate always-on listener (VoiceWakeManager) hand off a
   * command hands-free while reusing all the existing reliability handling (queueing while the
   * gateway is disconnected, one-turn-at-a-time sending, TTS pause/resume around the reply).
   */
  fun submitVoiceCommand(text: String) {
    queueRecognizedMessage(text)
    sendQueuedIfIdle()
  }

  /** Toggles manual microphone capture, draining partial transcripts when capture turns off. */
  fun setMicEnabled(enabled: Boolean) {
    if (_micEnabled.value == enabled) return
    _micEnabled.value = enabled
    if (enabled) {
      val pausedForTts =
        synchronized(ttsPauseLock) {
          if (ttsPauseDepth > 0) {
            resumeMicAfterTts = true
            true
          } else {
            false
          }
        }
      if (pausedForTts) {
        _statusText.value = if (_isSending.value) "Speaking · waiting for reply" else "Speaking…"
        return
      }
      transcriptionDrainJob?.cancel()
      transcriptionDrainJob = null
      _micCooldown.value = false
      start()
      sendQueuedIfIdle()
    } else {
      transcriptionDrainJob?.cancel()
      _micCooldown.value = true
      transcriptionDrainJob =
        scope.launch {
          delay(2000L)
          stop()
          val partial = _liveTranscript.value?.trim().orEmpty()
          if (partial.isNotEmpty()) {
            queueRecognizedMessage(partial)
          }
          transcriptionDrainJob = null
          _micCooldown.value = false
          sendQueuedIfIdle()
        }
    }
  }

  /** Immediately stops capture and drops any unsent partial transcript. */
  fun cancelMicCapture() {
    transcriptionDrainJob?.cancel()
    transcriptionDrainJob = null
    _micEnabled.value = false
    _micCooldown.value = false
    _liveTranscript.value = null
    stop()
  }

  /** Pauses capture while local TTS plays so speaker output is not transcribed as user speech. */
  suspend fun pauseForTts() {
    val shouldPause =
      synchronized(ttsPauseLock) {
        ttsPauseDepth += 1
        if (ttsPauseDepth > 1) return@synchronized false
        resumeMicAfterTts = _micEnabled.value
        val active = resumeMicAfterTts || transcriptionSessionId != null || _isListening.value
        if (!active) return@synchronized false
        stopRequested = true
        transcriptFlushJob?.cancel()
        transcriptFlushJob = null
        _isListening.value = false
        _inputLevel.value = 0f
        _liveTranscript.value = null
        _statusText.value = if (_isSending.value) "Speaking · waiting for reply" else "Speaking…"
        true
      }
    if (!shouldPause) return
    stopTranscription(preserveStatus = true)
  }

  /** Resumes capture after all nested TTS playback pauses have completed. */
  suspend fun resumeAfterTts() {
    val shouldResume =
      synchronized(ttsPauseLock) {
        if (ttsPauseDepth == 0) return@synchronized false
        ttsPauseDepth -= 1
        if (ttsPauseDepth > 0) return@synchronized false
        val resume = resumeMicAfterTts && _micEnabled.value
        resumeMicAfterTts = false
        if (!resume) {
          _statusText.value =
            when {
              _micEnabled.value && _isSending.value -> "Listening · sending queued voice"
              _micEnabled.value -> "Listening"
              _isSending.value -> "Mic off · sending…"
              else -> "Mic off"
            }
        }
        resume
      }
    if (!shouldResume) return
    stopRequested = false
    start()
    sendQueuedIfIdle()
  }

  /** Starts or stops gateway-dependent capture/send work when the operator session changes state. */
  fun onGatewayConnectionChanged(connected: Boolean) {
    gatewayConnected = connected
    if (connected) {
      if (_micEnabled.value && transcriptionSessionId == null) {
        start()
      }
      sendQueuedIfIdle()
      return
    }
    stopRequested = true
    stopTranscription(preserveStatus = true)
    pendingRunTimeoutJob?.cancel()
    pendingRunTimeoutJob = null
    pendingRunId = null
    pendingAssistantEntryId = null
    _isSending.value = false
    if (hasQueuedMessages()) {
      _statusText.value = queuedWaitingStatus()
    }
  }

  internal fun submitTranscribedMessage(text: String) {
    queueRecognizedMessage(text)
    sendQueuedIfIdle()
  }

  /** Handles transcription and chat events that update live voice transcript/reply state. */
  fun handleGatewayEvent(
    event: String,
    payloadJson: String?,
  ) {
    if (event == "talk.event") {
      handleTranscriptionEvent(payloadJson)
      return
    }
    if (event != "chat") return
    if (payloadJson.isNullOrBlank()) return
    val payload =
      try {
        json.parseToJsonElement(payloadJson).asObjectOrNull()
      } catch (_: Throwable) {
        null
      } ?: return

    val runId =
      pendingRunId ?: run {
        Log.d("MicCapture", "no pendingRunId — drop")
        return
      }
    val eventRunId = payload["runId"].asStringOrNull() ?: return
    if (eventRunId != runId) {
      Log.d("MicCapture", "runId mismatch: event=$eventRunId pending=$runId")
      return
    }

    when (payload["state"].asStringOrNull()) {
      "delta" -> {
        val deltaText = parseAssistantText(payload)
        if (!deltaText.isNullOrBlank()) {
          upsertPendingAssistant(text = deltaText.trim(), isStreaming = true)
        }
      }
      "final" -> {
        val finalText = parseAssistantText(payload)?.trim().orEmpty()
        if (finalText.isNotEmpty()) {
          upsertPendingAssistant(text = finalText, isStreaming = false)
          // playAssistantReplyAsync releases the pauseForTts() taken before sending once
          // speech playback actually finishes - do not resume here or the mic would come
          // back mid-reply and start competing with Ollama again before TTS even starts.
          playAssistantReplyAsync(finalText)
        } else {
          if (pendingAssistantEntryId != null) {
            updateConversationEntry(pendingAssistantEntryId!!, text = null, isStreaming = false)
          }
          resumeAfterTtsAsync()
        }
        completePendingTurn()
      }
      "error" -> {
        val errorMessage =
          payload["errorMessage"]
            .asStringOrNull()
            ?.trim()
            .orEmpty()
            .ifEmpty { "Voice request failed" }
        upsertPendingAssistant(text = errorMessage, isStreaming = false)
        completePendingTurn()
        resumeAfterTtsAsync()
      }
      "aborted" -> {
        upsertPendingAssistant(text = "Response aborted", isStreaming = false)
        completePendingTurn()
        resumeAfterTtsAsync()
      }
    }
  }

  private fun start() {
    stopRequested = false
    if (!hasMicPermission()) {
      _statusText.value = "Microphone permission required"
      _micEnabled.value = false
      return
    }
    if (!gatewayConnected) {
      _statusText.value = "Mic on · waiting for gateway"
      return
    }
    if (transcriptionSessionId != null || transcriptionStartJob?.isActive == true) return

    val startJob =
      scope.launch {
        var restartAfterCancellation = false
        try {
          val sessionId = createTranscriptionSession()
          if (stopRequested || !_micEnabled.value) {
            closeTranscriptionSession(sessionId)
            return@launch
          }
          transcriptionSessionId = sessionId
          _isListening.value = true
          _statusText.value = listeningStatus()
          startTranscriptionCapture(sessionId)
          Log.d(tag, "transcription session started sessionId=$sessionId")
        } catch (err: Throwable) {
          if (err is CancellationException) {
            restartAfterCancellation = _micEnabled.value && gatewayConnected && !stopRequested
            return@launch
          }
          _statusText.value = "Transcription unavailable: ${err.message ?: err::class.simpleName}"
          _micEnabled.value = false
          stopTranscription(preserveStatus = true)
        } finally {
          if (transcriptionStartJob === coroutineContext[Job]) {
            transcriptionStartJob = null
          }
          if (restartAfterCancellation) {
            start()
          }
        }
      }
    transcriptionStartJob = startJob
  }

  private fun stop() {
    stopRequested = true
    stopTranscription()
  }

  private fun stopTranscription(preserveStatus: Boolean = false) {
    val status = _statusText.value
    val sessionId = transcriptionSessionId
    transcriptionSessionId = null
    if (sessionId != null) {
      transcriptionStartJob?.cancel()
      transcriptionStartJob = null
    } else if (transcriptionStartJob?.isActive != true) {
      transcriptionStartJob = null
    }
    transcriptionCaptureJob?.cancel()
    transcriptionAppendJob?.cancel()
    transcriptionCaptureJob = null
    transcriptionAppendJob = null
    transcriptFlushJob?.cancel()
    transcriptFlushJob = null
    _isListening.value = false
    _inputLevel.value = 0f
    if (!preserveStatus) {
      _statusText.value = if (_isSending.value) "Mic off · sending…" else "Mic off"
    } else {
      _statusText.value = status
    }
    if (!sessionId.isNullOrBlank()) {
      scope.launch {
        try {
          closeTranscriptionSession(sessionId)
        } catch (err: Throwable) {
          if (err !is CancellationException) {
            Log.d(tag, "transcription close ignored: ${err.message ?: err::class.simpleName}")
          }
        }
      }
    }
  }

  private fun queueRecognizedMessage(text: String) {
    val message = text.trim()
    _liveTranscript.value = null
    if (!message.hasTranscriptContent()) return
    appendConversation(
      role = VoiceConversationRole.User,
      text = message,
    )
    enqueueMessage(message)
    publishQueue()
  }

  private fun scheduleTranscriptFlush(expectedText: String) {
    transcriptFlushJob?.cancel()
    transcriptFlushJob =
      scope.launch {
        delay(transcriptIdleFlushMs)
        if (!_micEnabled.value || _isSending.value) return@launch
        val current = _liveTranscript.value?.trim().orEmpty()
        if (current.isEmpty() || current != expectedText) return@launch
        flushedPartialTranscript = current
        queueRecognizedMessage(current)
        sendQueuedIfIdle()
      }
  }

  private fun publishQueue() {
    _queuedMessages.value = snapshotMessageQueue()
  }

  private fun sendQueuedIfIdle() {
    if (_isSending.value) return
    if (!hasQueuedMessages()) {
      if (_micEnabled.value) {
        _statusText.value = "Listening"
      } else {
        _statusText.value = "Mic off"
      }
      return
    }
    if (!gatewayConnected) {
      _statusText.value = queuedWaitingStatus()
      return
    }

    val next = firstQueuedMessage() ?: return
    _isSending.value = true
    pendingRunTimeoutJob?.cancel()
    pendingRunTimeoutJob = null
    _statusText.value = if (_micEnabled.value) "Listening · sending queued voice" else "Sending queued voice"

    scope.launch {
      // Ollama and whisper-server are both CPU-bound on this hardware; letting dictation keep
      // re-listening while the agent is still generating starves the reply of CPU and stalls
      // transcription badly. Pause capture for the whole "waiting for reply" window, not just
      // TTS playback - resumeAfterTts() below is the matching release for every exit path that
      // does not itself trigger spoken playback (playAssistantReplyAsync releases its own case).
      pauseForTts()
      try {
        val ack =
          sendToGateway(next) { earlyRunId ->
            // Called with the idempotency key before chat.send fires so that
            // pendingRunId is populated before any chat events can arrive.
            pendingRunId = earlyRunId
          }
        val runId = ack.runId
        // Update to the real runId if the gateway returned a different one.
        if (runId != null && runId != pendingRunId) pendingRunId = runId
        when {
          ack.isTerminalSuccess -> {
            completePendingTurn()
            resumeAfterTts()
            refreshAfterTerminalSuccess()
          }
          ack.isTerminalFailure -> {
            completePendingTurn()
            resumeAfterTts()
            _statusText.value = "Send failed: Chat failed before the run started; try again."
          }
          runId == null -> {
            completePendingTurn()
            resumeAfterTts()
          }
          else -> {
            armPendingRunTimeout(runId)
          }
        }
      } catch (err: Throwable) {
        pendingRunTimeoutJob?.cancel()
        pendingRunTimeoutJob = null
        _isSending.value = false
        pendingRunId = null
        pendingAssistantEntryId = null
        resumeAfterTts()
        _statusText.value =
          if (!gatewayConnected) {
            queuedWaitingStatus()
          } else {
            "Send failed: ${err.message ?: err::class.simpleName}"
          }
      }
    }
  }

  private fun armPendingRunTimeout(runId: String) {
    pendingRunTimeoutJob?.cancel()
    pendingRunTimeoutJob =
      scope.launch {
        delay(pendingRunTimeoutMs)
        if (pendingRunId != runId) return@launch
        pendingRunId = null
        pendingAssistantEntryId = null
        _isSending.value = false
        resumeAfterTts()
        _statusText.value =
          if (gatewayConnected) {
            "Voice reply timed out; retrying queued turn"
          } else {
            queuedWaitingStatus()
          }
        sendQueuedIfIdle()
      }
  }

  private fun completePendingTurn() {
    pendingRunTimeoutJob?.cancel()
    pendingRunTimeoutJob = null
    if (removeFirstQueuedMessage() != null) {
      publishQueue()
    }
    pendingRunId = null
    pendingAssistantEntryId = null
    _isSending.value = false
    sendQueuedIfIdle()
  }

  private fun queuedWaitingStatus(): String = "${queuedMessageCount()} queued · waiting for gateway"

  private fun appendConversation(
    role: VoiceConversationRole,
    text: String,
    isStreaming: Boolean = false,
  ): String {
    val id = UUID.randomUUID().toString()
    _conversation.value =
      (_conversation.value + VoiceConversationEntry(id = id, role = role, text = text, isStreaming = isStreaming))
        .takeLast(maxConversationEntries)
    return id
  }

  private fun updateConversationEntry(
    id: String,
    text: String?,
    isStreaming: Boolean,
  ) {
    val current = _conversation.value
    if (current.isEmpty()) return

    val targetIndex =
      when {
        current[current.lastIndex].id == id -> current.lastIndex
        else -> current.indexOfFirst { it.id == id }
      }
    if (targetIndex < 0) return

    val entry = current[targetIndex]
    val updatedText = text ?: entry.text
    if (updatedText == entry.text && entry.isStreaming == isStreaming) return
    val updated = current.toMutableList()
    updated[targetIndex] = entry.copy(text = updatedText, isStreaming = isStreaming)
    _conversation.value = updated
  }

  private fun upsertPendingAssistant(
    text: String,
    isStreaming: Boolean,
  ) {
    val currentId = pendingAssistantEntryId
    if (currentId == null) {
      pendingAssistantEntryId =
        appendConversation(
          role = VoiceConversationRole.Assistant,
          text = text,
          isStreaming = isStreaming,
        )
      return
    }
    updateConversationEntry(id = currentId, text = text, isStreaming = isStreaming)
  }

  private fun playAssistantReplyAsync(text: String) {
    val spoken = text.trim()
    if (spoken.isEmpty()) {
      resumeAfterTtsAsync()
      return
    }
    scope.launch {
      try {
        speakAssistantReply(spoken)
      } catch (err: Throwable) {
        Log.w(tag, "assistant speech failed: ${err.message ?: err::class.simpleName}")
      } finally {
        // Matches the pauseForTts() taken in sendQueuedIfIdle before this reply was requested.
        resumeAfterTts()
      }
    }
  }

  /** Non-suspend call site for resumeAfterTts(), for use from handleGatewayEvent. */
  private fun resumeAfterTtsAsync() {
    scope.launch { resumeAfterTts() }
  }

  @SuppressLint("MissingPermission")
  private fun startTranscriptionCapture(sessionId: String) {
    transcriptionCaptureJob?.cancel()
    transcriptionAppendJob?.cancel()
    val audioFrames =
      Channel<ByteArray>(
        capacity = 4,
        onBufferOverflow = BufferOverflow.DROP_OLDEST,
      )
    // Drop oldest frames under network backpressure so the live transcription
    // session stays close to real time instead of replaying stale audio.
    transcriptionAppendJob =
      scope.launch(Dispatchers.IO) {
        for (frame in audioFrames) {
          if (transcriptionSessionId != sessionId) continue
          try {
            appendTranscriptionAudio(sessionId, pcm16ToPcmu(frame)) { message ->
              failTranscription(sessionId, message)
            }
          } catch (err: Throwable) {
            if (err is CancellationException) throw err
            failTranscription(sessionId, err.message ?: err::class.simpleName ?: "request failed")
          }
        }
      }
    transcriptionCaptureJob =
      scope.launch(Dispatchers.IO) {
        var audioInput: AndroidAudioInputSession? = null
        try {
          val frameBytes = transcriptionSampleRateHz * 2 * transcriptionAudioFrameMs / 1000
          audioInput = AndroidAudioInputSession.open(context, transcriptionSampleRateHz, frameBytes)
          val buffer = ByteArray(frameBytes)
          audioInput.startRecording()
          while (coroutineContext.isActive && _micEnabled.value && transcriptionSessionId == sessionId) {
            val read = audioInput.read(buffer, 0, buffer.size)
            if (read <= 0) continue
            _inputLevel.value = pcm16Level(buffer, read)
            audioFrames.trySend(buffer.copyOf(read))
          }
        } catch (err: Throwable) {
          if (err is CancellationException) throw err
          failTranscription(sessionId, err.message ?: err::class.simpleName ?: "capture failed")
        } finally {
          audioFrames.close()
          audioInput?.close()
        }
      }
  }

  private fun handleTranscriptionEvent(payloadJson: String?) {
    if (payloadJson.isNullOrBlank()) return
    val obj =
      try {
        json.parseToJsonElement(payloadJson).asObjectOrNull()
      } catch (_: Throwable) {
        null
      } ?: return
    val sessionId = obj["transcriptionSessionId"].asStringOrNull() ?: obj["sessionId"].asStringOrNull()
    val currentSessionId = transcriptionSessionId
    if (currentSessionId == null || sessionId != currentSessionId) return

    when (obj["type"].asStringOrNull()) {
      "ready", "inputAudio", "speechStart" -> {
        _isListening.value = true
        _statusText.value = listeningStatus()
      }
      "partial" -> {
        val text = obj["text"].asStringOrNull()?.trim().orEmpty()
        if (text.isNotEmpty()) {
          _liveTranscript.value = text
          scheduleTranscriptFlush(text)
        }
      }
      "transcript" -> {
        transcriptFlushJob?.cancel()
        transcriptFlushJob = null
        val text = obj["text"].asStringOrNull()?.trim().orEmpty()
        if (text.isNotEmpty()) {
          if (text != flushedPartialTranscript) {
            submitTranscribedMessage(text)
          } else {
            flushedPartialTranscript = null
            _liveTranscript.value = null
          }
        }
      }
      "error" -> {
        val message =
          obj["message"]
            .asStringOrNull()
            ?.trim()
            .orEmpty()
            .ifEmpty { "transcription failed" }
        failTranscription(currentSessionId, message)
      }
      "close" -> {
        _micEnabled.value = false
        stopTranscription()
      }
    }
  }

  private fun failTranscription(
    sessionId: String,
    message: String,
  ) {
    if (transcriptionSessionId != sessionId) return
    _statusText.value = "Transcription failed: $message"
    _micEnabled.value = false
    stopTranscription(preserveStatus = true)
  }

  private fun listeningStatus(): String =
    when {
      _isSending.value -> "Listening · sending queued voice"
      hasQueuedMessages() -> "Listening · ${queuedMessageCount()} queued"
      else -> "Listening"
    }

  private fun pcm16Level(
    frame: ByteArray,
    length: Int,
  ): Float {
    var total = 0L
    var count = 0
    var index = 0
    val limit = length - (length % 2)
    while (index < limit) {
      val sample =
        (frame[index].toInt() and 0xff) or
          (frame[index + 1].toInt() shl 8)
      total += kotlin.math.abs(sample.toShort().toInt())
      count += 1
      index += 2
    }
    if (count == 0) return 0f
    return ((total / count).toFloat() / Short.MAX_VALUE).coerceIn(0f, 1f)
  }


  private fun hasMicPermission(): Boolean =
    (
      ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
        PackageManager.PERMISSION_GRANTED
    )

  private fun parseAssistantText(payload: JsonObject): String? = ChatEventText.assistantTextFromPayload(payload)
}

private fun kotlinx.serialization.json.JsonElement?.asObjectOrNull(): JsonObject? = this as? JsonObject

private fun kotlinx.serialization.json.JsonElement?.asStringOrNull(): String? = (this as? JsonPrimitive)?.takeIf { it.isString }?.content

private fun String.hasTranscriptContent(): Boolean = any { it.isLetterOrDigit() }
