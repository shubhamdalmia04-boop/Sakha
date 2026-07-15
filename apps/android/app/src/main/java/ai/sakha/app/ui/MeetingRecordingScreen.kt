package ai.sakha.app.ui

import ai.sakha.app.MainViewModel
import ai.sakha.app.voice.MeetingTranscriptEntry
import ai.sakha.app.voice.MeetingTranscriptKind
import ai.sakha.app.ui.design.ClawPlainIconButton
import ai.sakha.app.ui.design.ClawPrimaryButton
import ai.sakha.app.ui.design.ClawScaffold
import ai.sakha.app.ui.design.ClawTheme
import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat

/** Meeting Intelligence live translation (Phase 3): record, live transcript+translation, save. */
@Composable
internal fun MeetingRecordingScreen(
  viewModel: MainViewModel,
  onBack: () -> Unit,
) {
  val context = LocalContext.current
  val isRecording by viewModel.meetingRecordingIsRecording.collectAsState()
  val transcript by viewModel.meetingRecordingTranscript.collectAsState()
  val statusText by viewModel.meetingRecordingStatusText.collectAsState()

  val requestMicPermission =
    rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
      if (granted) viewModel.startMeetingRecording()
    }

  ClawScaffold(
    contentPadding = PaddingValues(start = 20.dp, top = 13.dp, end = 20.dp, bottom = 6.dp),
    contentWindowInsets = WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal),
  ) {
    Column(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        ClawPlainIconButton(icon = Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", onClick = onBack)
      }

      Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(text = "Meeting", style = ClawTheme.type.display.copy(fontSize = 14.8.sp, lineHeight = 18.sp), color = ClawTheme.colors.text, maxLines = 1)
        Text(
          text = "Hold the phone up during a meeting for live translation. OpenAI is used only " +
            "for the live transcript+translation; the saved record is summarized locally.",
          style = ClawTheme.type.caption.copy(fontSize = 12.5.sp, lineHeight = 16.sp),
          color = ClawTheme.colors.textMuted,
        )
      }

      if (!statusText.isNullOrBlank()) {
        Text(text = statusText ?: "", style = ClawTheme.type.caption, color = ClawTheme.colors.textMuted)
      }

      Box(modifier = Modifier.fillMaxSize().weight(1f)) {
        if (transcript.isEmpty()) {
          Text(
            text = if (isRecording) "Listening…" else "Tap Record to start.",
            style = ClawTheme.type.body,
            color = ClawTheme.colors.textMuted,
          )
        } else {
          LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(transcript) { entry -> MeetingTranscriptRow(entry) }
          }
        }
      }

      ClawPrimaryButton(
        text = if (isRecording) "Stop & Save" else "Record",
        onClick = {
          if (isRecording) {
            viewModel.stopMeetingRecording()
            return@ClawPrimaryButton
          }
          val hasMicPermission =
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
              android.content.pm.PackageManager.PERMISSION_GRANTED
          if (hasMicPermission) {
            viewModel.startMeetingRecording()
          } else {
            requestMicPermission.launch(Manifest.permission.RECORD_AUDIO)
          }
        },
      )
    }
  }
}

@Composable
private fun MeetingTranscriptRow(entry: MeetingTranscriptEntry) {
  val isTranslation = entry.kind == MeetingTranscriptKind.Translation
  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(7.dp),
    color = if (isTranslation) ClawTheme.colors.surfaceRaised else ClawTheme.colors.canvas,
    contentColor = ClawTheme.colors.text,
  ) {
    Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(
        text = if (isTranslation) "Translation" else "Transcript",
        style = ClawTheme.type.caption.copy(fontSize = 11.sp, lineHeight = 14.sp),
        color = ClawTheme.colors.textMuted,
      )
      Text(
        text = entry.text,
        style = ClawTheme.type.body,
        color = ClawTheme.colors.text,
        overflow = TextOverflow.Ellipsis,
      )
    }
  }
}
