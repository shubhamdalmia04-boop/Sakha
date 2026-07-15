package ai.sakha.app

/**
 * Persisted voice capture mode that controls foreground-service microphone requirements.
 */
enum class VoiceCaptureMode {
  Off,
  ManualMic,
  TalkMode,
  MeetingRecording,
}
