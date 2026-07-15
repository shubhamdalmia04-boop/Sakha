import Foundation

public enum SakhaRemindersCommand: String, Codable, Sendable {
    case list = "reminders.list"
    case add = "reminders.add"
}

public enum SakhaReminderStatusFilter: String, Codable, Sendable {
    case incomplete
    case completed
    case all
}

public struct SakhaRemindersListParams: Codable, Sendable, Equatable {
    public var status: SakhaReminderStatusFilter?
    public var limit: Int?

    public init(status: SakhaReminderStatusFilter? = nil, limit: Int? = nil) {
        self.status = status
        self.limit = limit
    }
}

public struct SakhaRemindersAddParams: Codable, Sendable, Equatable {
    public var title: String
    public var dueISO: String?
    public var notes: String?
    public var listId: String?
    public var listName: String?

    public init(
        title: String,
        dueISO: String? = nil,
        notes: String? = nil,
        listId: String? = nil,
        listName: String? = nil)
    {
        self.title = title
        self.dueISO = dueISO
        self.notes = notes
        self.listId = listId
        self.listName = listName
    }
}

public struct SakhaReminderPayload: Codable, Sendable, Equatable {
    public var identifier: String
    public var title: String
    public var dueISO: String?
    public var completed: Bool
    public var listName: String?

    public init(
        identifier: String,
        title: String,
        dueISO: String? = nil,
        completed: Bool,
        listName: String? = nil)
    {
        self.identifier = identifier
        self.title = title
        self.dueISO = dueISO
        self.completed = completed
        self.listName = listName
    }
}

public struct SakhaRemindersListPayload: Codable, Sendable, Equatable {
    public var reminders: [SakhaReminderPayload]

    public init(reminders: [SakhaReminderPayload]) {
        self.reminders = reminders
    }
}

public struct SakhaRemindersAddPayload: Codable, Sendable, Equatable {
    public var reminder: SakhaReminderPayload

    public init(reminder: SakhaReminderPayload) {
        self.reminder = reminder
    }
}
