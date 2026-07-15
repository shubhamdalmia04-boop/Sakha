package ai.sakha.app.node

import ai.sakha.app.protocol.SakhaCalendarCommand
import ai.sakha.app.protocol.SakhaCallLogCommand
import ai.sakha.app.protocol.SakhaCameraCommand
import ai.sakha.app.protocol.SakhaCapability
import ai.sakha.app.protocol.SakhaContactsCommand
import ai.sakha.app.protocol.SakhaDeviceCommand
import ai.sakha.app.protocol.SakhaLocationCommand
import ai.sakha.app.protocol.SakhaMotionCommand
import ai.sakha.app.protocol.SakhaNotificationsCommand
import ai.sakha.app.protocol.SakhaPhotosCommand
import ai.sakha.app.protocol.SakhaSmsCommand
import ai.sakha.app.protocol.SakhaSystemCommand
import ai.sakha.app.protocol.SakhaTalkCommand
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class InvokeCommandRegistryTest {
  private val coreCapabilities =
    setOf(
      SakhaCapability.Canvas.rawValue,
      SakhaCapability.Device.rawValue,
      SakhaCapability.Notifications.rawValue,
      SakhaCapability.System.rawValue,
      SakhaCapability.Talk.rawValue,
      SakhaCapability.Contacts.rawValue,
      SakhaCapability.Calendar.rawValue,
    )

  private val optionalCapabilities =
    setOf(
      SakhaCapability.Camera.rawValue,
      SakhaCapability.Location.rawValue,
      SakhaCapability.Sms.rawValue,
      SakhaCapability.CallLog.rawValue,
      SakhaCapability.VoiceWake.rawValue,
      SakhaCapability.Motion.rawValue,
      SakhaCapability.Photos.rawValue,
    )

  private val coreCommands =
    setOf(
      SakhaDeviceCommand.Status.rawValue,
      SakhaDeviceCommand.Info.rawValue,
      SakhaDeviceCommand.Permissions.rawValue,
      SakhaDeviceCommand.Health.rawValue,
      SakhaNotificationsCommand.List.rawValue,
      SakhaNotificationsCommand.Actions.rawValue,
      SakhaSystemCommand.Notify.rawValue,
      SakhaTalkCommand.PttStart.rawValue,
      SakhaTalkCommand.PttStop.rawValue,
      SakhaTalkCommand.PttCancel.rawValue,
      SakhaTalkCommand.PttOnce.rawValue,
      SakhaContactsCommand.Search.rawValue,
      SakhaContactsCommand.Add.rawValue,
      SakhaCalendarCommand.Events.rawValue,
      SakhaCalendarCommand.Add.rawValue,
    )

  private val optionalCommands =
    setOf(
      SakhaCameraCommand.Snap.rawValue,
      SakhaCameraCommand.Clip.rawValue,
      SakhaCameraCommand.List.rawValue,
      SakhaLocationCommand.Get.rawValue,
      SakhaMotionCommand.Activity.rawValue,
      SakhaMotionCommand.Pedometer.rawValue,
      SakhaSmsCommand.Send.rawValue,
      SakhaSmsCommand.Search.rawValue,
      SakhaCallLogCommand.Search.rawValue,
      SakhaPhotosCommand.Latest.rawValue,
    )

  private val debugCommands = setOf("debug.logs", "debug.ed25519")

  @Test
  fun advertisedCapabilities_respectsFeatureAvailability() {
    val capabilities = InvokeCommandRegistry.advertisedCapabilities(defaultFlags())

    assertContainsAll(capabilities, coreCapabilities)
    assertMissingAll(capabilities, optionalCapabilities)
  }

  @Test
  fun advertisedCapabilities_includesFeatureCapabilitiesWhenEnabled() {
    val capabilities =
      InvokeCommandRegistry.advertisedCapabilities(
        defaultFlags(
          cameraEnabled = true,
          locationEnabled = true,
          sendSmsAvailable = true,
          readSmsAvailable = true,
          smsSearchPossible = true,
          callLogAvailable = true,
          photosAvailable = true,
          voiceWakeEnabled = true,
          motionActivityAvailable = true,
          motionPedometerAvailable = true,
        ),
      )

    assertContainsAll(capabilities, coreCapabilities + optionalCapabilities)
  }

  @Test
  fun advertisedCommands_respectsFeatureAvailability() {
    val commands = InvokeCommandRegistry.advertisedCommands(defaultFlags())

    assertContainsAll(commands, coreCommands)
    assertMissingAll(commands, optionalCommands + debugCommands)
  }

  @Test
  fun advertisedCommands_includesDeviceAppsOnlyWhenUserOptedIn() {
    val disabled = InvokeCommandRegistry.advertisedCommands(defaultFlags(installedAppsSharingEnabled = false))
    val enabled = InvokeCommandRegistry.advertisedCommands(defaultFlags(installedAppsSharingEnabled = true))

    assertFalse(disabled.contains(SakhaDeviceCommand.Apps.rawValue))
    assertTrue(enabled.contains(SakhaDeviceCommand.Apps.rawValue))
  }

  @Test
  fun advertisedCommands_includesFeatureCommandsWhenEnabled() {
    val commands =
      InvokeCommandRegistry.advertisedCommands(
        defaultFlags(
          cameraEnabled = true,
          locationEnabled = true,
          sendSmsAvailable = true,
          readSmsAvailable = true,
          smsSearchPossible = true,
          callLogAvailable = true,
          photosAvailable = true,
          motionActivityAvailable = true,
          motionPedometerAvailable = true,
          debugBuild = true,
        ),
      )

    assertContainsAll(commands, coreCommands + optionalCommands + debugCommands)
  }

  @Test
  fun advertisedCommands_onlyIncludesSupportedMotionCommands() {
    val commands =
      InvokeCommandRegistry.advertisedCommands(
        NodeRuntimeFlags(
          cameraEnabled = false,
          locationEnabled = false,
          sendSmsAvailable = false,
          readSmsAvailable = false,
          smsSearchPossible = false,
          callLogAvailable = false,
          photosAvailable = false,
          voiceWakeEnabled = false,
          motionActivityAvailable = true,
          motionPedometerAvailable = false,
          installedAppsSharingEnabled = false,
          debugBuild = false,
        ),
      )

    assertTrue(commands.contains(SakhaMotionCommand.Activity.rawValue))
    assertFalse(commands.contains(SakhaMotionCommand.Pedometer.rawValue))
  }

  @Test
  fun advertisedCommands_splitsSmsSendAndSearchAvailability() {
    val readOnlyCommands =
      InvokeCommandRegistry.advertisedCommands(
        defaultFlags(readSmsAvailable = true, smsSearchPossible = true),
      )
    val sendOnlyCommands =
      InvokeCommandRegistry.advertisedCommands(
        defaultFlags(sendSmsAvailable = true),
      )
    val requestableSearchCommands =
      InvokeCommandRegistry.advertisedCommands(
        defaultFlags(smsSearchPossible = true),
      )

    assertTrue(readOnlyCommands.contains(SakhaSmsCommand.Search.rawValue))
    assertFalse(readOnlyCommands.contains(SakhaSmsCommand.Send.rawValue))
    assertTrue(sendOnlyCommands.contains(SakhaSmsCommand.Send.rawValue))
    assertFalse(sendOnlyCommands.contains(SakhaSmsCommand.Search.rawValue))
    assertTrue(requestableSearchCommands.contains(SakhaSmsCommand.Search.rawValue))
  }

  @Test
  fun advertisedCapabilities_includeSmsWhenEitherSmsPathIsAvailable() {
    val readOnlyCapabilities =
      InvokeCommandRegistry.advertisedCapabilities(
        defaultFlags(readSmsAvailable = true),
      )
    val sendOnlyCapabilities =
      InvokeCommandRegistry.advertisedCapabilities(
        defaultFlags(sendSmsAvailable = true),
      )
    val requestableSearchCapabilities =
      InvokeCommandRegistry.advertisedCapabilities(
        defaultFlags(smsSearchPossible = true),
      )

    assertTrue(readOnlyCapabilities.contains(SakhaCapability.Sms.rawValue))
    assertTrue(sendOnlyCapabilities.contains(SakhaCapability.Sms.rawValue))
    assertFalse(requestableSearchCapabilities.contains(SakhaCapability.Sms.rawValue))
  }

  @Test
  fun advertisedCommands_excludesCallLogWhenUnavailable() {
    val commands = InvokeCommandRegistry.advertisedCommands(defaultFlags(callLogAvailable = false))

    assertFalse(commands.contains(SakhaCallLogCommand.Search.rawValue))
  }

  @Test
  fun advertisedCapabilities_excludesCallLogWhenUnavailable() {
    val capabilities = InvokeCommandRegistry.advertisedCapabilities(defaultFlags(callLogAvailable = false))

    assertFalse(capabilities.contains(SakhaCapability.CallLog.rawValue))
  }

  @Test
  fun advertisedPhotosSurface_respectsFeatureAvailability() {
    val disabledFlags = defaultFlags(photosAvailable = false)
    val enabledFlags = defaultFlags(photosAvailable = true)

    assertFalse(InvokeCommandRegistry.advertisedCapabilities(disabledFlags).contains(SakhaCapability.Photos.rawValue))
    assertFalse(InvokeCommandRegistry.advertisedCommands(disabledFlags).contains(SakhaPhotosCommand.Latest.rawValue))
    assertTrue(InvokeCommandRegistry.advertisedCapabilities(enabledFlags).contains(SakhaCapability.Photos.rawValue))
    assertTrue(InvokeCommandRegistry.advertisedCommands(enabledFlags).contains(SakhaPhotosCommand.Latest.rawValue))
  }

  @Test
  fun advertisedCapabilities_includesVoiceWakeWithoutAdvertisingCommands() {
    val capabilities = InvokeCommandRegistry.advertisedCapabilities(defaultFlags(voiceWakeEnabled = true))
    val commands = InvokeCommandRegistry.advertisedCommands(defaultFlags(voiceWakeEnabled = true))

    assertTrue(capabilities.contains(SakhaCapability.VoiceWake.rawValue))
    assertFalse(commands.any { it.contains("voice", ignoreCase = true) })
  }

  @Test
  fun find_returnsForegroundMetadataForCameraCommands() {
    val list = InvokeCommandRegistry.find(SakhaCameraCommand.List.rawValue)
    val location = InvokeCommandRegistry.find(SakhaLocationCommand.Get.rawValue)
    val pttStart = InvokeCommandRegistry.find(SakhaTalkCommand.PttStart.rawValue)
    val pttStop = InvokeCommandRegistry.find(SakhaTalkCommand.PttStop.rawValue)
    val pttCancel = InvokeCommandRegistry.find(SakhaTalkCommand.PttCancel.rawValue)
    val pttOnce = InvokeCommandRegistry.find(SakhaTalkCommand.PttOnce.rawValue)

    assertNotNull(list)
    assertEquals(true, list?.requiresForeground)
    assertNotNull(location)
    assertEquals(false, location?.requiresForeground)
    assertNotNull(pttStart)
    assertEquals(false, pttStart?.requiresForeground)
    assertNotNull(pttStop)
    assertEquals(false, pttStop?.requiresForeground)
    assertNotNull(pttCancel)
    assertEquals(false, pttCancel?.requiresForeground)
    assertNotNull(pttOnce)
    assertEquals(true, pttOnce?.requiresForeground)
  }

  @Test
  fun find_returnsNullForUnknownCommand() {
    assertNull(InvokeCommandRegistry.find("not.real"))
  }

  private fun defaultFlags(
    cameraEnabled: Boolean = false,
    locationEnabled: Boolean = false,
    sendSmsAvailable: Boolean = false,
    readSmsAvailable: Boolean = false,
    smsSearchPossible: Boolean = false,
    callLogAvailable: Boolean = false,
    photosAvailable: Boolean = false,
    voiceWakeEnabled: Boolean = false,
    motionActivityAvailable: Boolean = false,
    motionPedometerAvailable: Boolean = false,
    installedAppsSharingEnabled: Boolean = false,
    debugBuild: Boolean = false,
  ): NodeRuntimeFlags =
    NodeRuntimeFlags(
      cameraEnabled = cameraEnabled,
      locationEnabled = locationEnabled,
      sendSmsAvailable = sendSmsAvailable,
      readSmsAvailable = readSmsAvailable,
      smsSearchPossible = smsSearchPossible,
      callLogAvailable = callLogAvailable,
      photosAvailable = photosAvailable,
      voiceWakeEnabled = voiceWakeEnabled,
      motionActivityAvailable = motionActivityAvailable,
      motionPedometerAvailable = motionPedometerAvailable,
      installedAppsSharingEnabled = installedAppsSharingEnabled,
      debugBuild = debugBuild,
    )

  private fun assertContainsAll(
    actual: List<String>,
    expected: Set<String>,
  ) {
    expected.forEach { value -> assertTrue(actual.contains(value)) }
  }

  private fun assertMissingAll(
    actual: List<String>,
    forbidden: Set<String>,
  ) {
    forbidden.forEach { value -> assertFalse(actual.contains(value)) }
  }
}
