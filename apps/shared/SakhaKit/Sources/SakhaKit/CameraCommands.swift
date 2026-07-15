import Foundation

public enum SakhaCameraCommand: String, Codable, Sendable {
    case list = "camera.list"
    case snap = "camera.snap"
    case clip = "camera.clip"
}

public enum SakhaCameraFacing: String, Codable, Sendable {
    case back
    case front
}

public enum SakhaCameraImageFormat: String, Codable, Sendable {
    case jpg
    case jpeg
}

public enum SakhaCameraVideoFormat: String, Codable, Sendable {
    case mp4
}

public struct SakhaCameraSnapParams: Codable, Sendable, Equatable {
    public var facing: SakhaCameraFacing?
    public var maxWidth: Int?
    public var quality: Double?
    public var format: SakhaCameraImageFormat?
    public var deviceId: String?
    public var delayMs: Int?

    public init(
        facing: SakhaCameraFacing? = nil,
        maxWidth: Int? = nil,
        quality: Double? = nil,
        format: SakhaCameraImageFormat? = nil,
        deviceId: String? = nil,
        delayMs: Int? = nil)
    {
        self.facing = facing
        self.maxWidth = maxWidth
        self.quality = quality
        self.format = format
        self.deviceId = deviceId
        self.delayMs = delayMs
    }
}

public struct SakhaCameraClipParams: Codable, Sendable, Equatable {
    public var facing: SakhaCameraFacing?
    public var durationMs: Int?
    public var includeAudio: Bool?
    public var format: SakhaCameraVideoFormat?
    public var deviceId: String?

    public init(
        facing: SakhaCameraFacing? = nil,
        durationMs: Int? = nil,
        includeAudio: Bool? = nil,
        format: SakhaCameraVideoFormat? = nil,
        deviceId: String? = nil)
    {
        self.facing = facing
        self.durationMs = durationMs
        self.includeAudio = includeAudio
        self.format = format
        self.deviceId = deviceId
    }
}
