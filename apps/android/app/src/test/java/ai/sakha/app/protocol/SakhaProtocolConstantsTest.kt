package ai.sakha.app.protocol

import org.junit.Assert.assertEquals
import org.junit.Test

class SakhaProtocolConstantsTest {
  @Test
  fun canvasCommandsUseStableStrings() {
    assertEquals("canvas.present", SakhaCanvasCommand.Present.rawValue)
    assertEquals("canvas.hide", SakhaCanvasCommand.Hide.rawValue)
    assertEquals("canvas.navigate", SakhaCanvasCommand.Navigate.rawValue)
    assertEquals("canvas.eval", SakhaCanvasCommand.Eval.rawValue)
    assertEquals("canvas.snapshot", SakhaCanvasCommand.Snapshot.rawValue)
  }

  @Test
  fun a2uiCommandsUseStableStrings() {
    assertEquals("canvas.a2ui.push", SakhaCanvasA2UICommand.Push.rawValue)
    assertEquals("canvas.a2ui.pushJSONL", SakhaCanvasA2UICommand.PushJSONL.rawValue)
    assertEquals("canvas.a2ui.reset", SakhaCanvasA2UICommand.Reset.rawValue)
  }

  @Test
  fun capabilitiesUseStableStrings() {
    assertEquals("canvas", SakhaCapability.Canvas.rawValue)
    assertEquals("camera", SakhaCapability.Camera.rawValue)
    assertEquals("voiceWake", SakhaCapability.VoiceWake.rawValue)
    assertEquals("talk", SakhaCapability.Talk.rawValue)
    assertEquals("location", SakhaCapability.Location.rawValue)
    assertEquals("sms", SakhaCapability.Sms.rawValue)
    assertEquals("device", SakhaCapability.Device.rawValue)
    assertEquals("notifications", SakhaCapability.Notifications.rawValue)
    assertEquals("system", SakhaCapability.System.rawValue)
    assertEquals("photos", SakhaCapability.Photos.rawValue)
    assertEquals("contacts", SakhaCapability.Contacts.rawValue)
    assertEquals("calendar", SakhaCapability.Calendar.rawValue)
    assertEquals("motion", SakhaCapability.Motion.rawValue)
    assertEquals("callLog", SakhaCapability.CallLog.rawValue)
  }

  @Test
  fun cameraCommandsUseStableStrings() {
    assertEquals("camera.list", SakhaCameraCommand.List.rawValue)
    assertEquals("camera.snap", SakhaCameraCommand.Snap.rawValue)
    assertEquals("camera.clip", SakhaCameraCommand.Clip.rawValue)
  }

  @Test
  fun notificationsCommandsUseStableStrings() {
    assertEquals("notifications.list", SakhaNotificationsCommand.List.rawValue)
    assertEquals("notifications.actions", SakhaNotificationsCommand.Actions.rawValue)
  }

  @Test
  fun deviceCommandsUseStableStrings() {
    assertEquals("device.status", SakhaDeviceCommand.Status.rawValue)
    assertEquals("device.info", SakhaDeviceCommand.Info.rawValue)
    assertEquals("device.permissions", SakhaDeviceCommand.Permissions.rawValue)
    assertEquals("device.health", SakhaDeviceCommand.Health.rawValue)
    assertEquals("device.apps", SakhaDeviceCommand.Apps.rawValue)
  }

  @Test
  fun systemCommandsUseStableStrings() {
    assertEquals("system.notify", SakhaSystemCommand.Notify.rawValue)
  }

  @Test
  fun photosCommandsUseStableStrings() {
    assertEquals("photos.latest", SakhaPhotosCommand.Latest.rawValue)
  }

  @Test
  fun contactsCommandsUseStableStrings() {
    assertEquals("contacts.search", SakhaContactsCommand.Search.rawValue)
    assertEquals("contacts.add", SakhaContactsCommand.Add.rawValue)
  }

  @Test
  fun calendarCommandsUseStableStrings() {
    assertEquals("calendar.events", SakhaCalendarCommand.Events.rawValue)
    assertEquals("calendar.add", SakhaCalendarCommand.Add.rawValue)
  }

  @Test
  fun motionCommandsUseStableStrings() {
    assertEquals("motion.activity", SakhaMotionCommand.Activity.rawValue)
    assertEquals("motion.pedometer", SakhaMotionCommand.Pedometer.rawValue)
  }

  @Test
  fun smsCommandsUseStableStrings() {
    assertEquals("sms.send", SakhaSmsCommand.Send.rawValue)
    assertEquals("sms.search", SakhaSmsCommand.Search.rawValue)
  }

  @Test
  fun talkCommandsUseStableStrings() {
    assertEquals("talk.ptt.start", SakhaTalkCommand.PttStart.rawValue)
    assertEquals("talk.ptt.stop", SakhaTalkCommand.PttStop.rawValue)
    assertEquals("talk.ptt.cancel", SakhaTalkCommand.PttCancel.rawValue)
    assertEquals("talk.ptt.once", SakhaTalkCommand.PttOnce.rawValue)
  }

  @Test
  fun callLogCommandsUseStableStrings() {
    assertEquals("callLog.search", SakhaCallLogCommand.Search.rawValue)
  }
}
