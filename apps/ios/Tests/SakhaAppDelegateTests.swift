import Foundation
import Testing
@testable import Sakha

@Suite(.serialized) struct SakhaAppDelegateTests {
    @Test @MainActor func `resolves registry model before view task assigns delegate model`() {
        let registryModel = NodeAppModel()
        SakhaAppModelRegistry.appModel = registryModel
        defer { SakhaAppModelRegistry.appModel = nil }

        let delegate = SakhaAppDelegate()

        #expect(delegate._test_resolvedAppModel() === registryModel)
    }

    @Test @MainActor func `prefers explicit delegate model over registry fallback`() {
        let registryModel = NodeAppModel()
        let explicitModel = NodeAppModel()
        SakhaAppModelRegistry.appModel = registryModel
        defer { SakhaAppModelRegistry.appModel = nil }

        let delegate = SakhaAppDelegate()
        delegate.appModel = explicitModel

        #expect(delegate._test_resolvedAppModel() === explicitModel)
    }

    @Test @MainActor func `derives background refresh task identifier from app bundle identifier`() {
        let delegate = SakhaAppDelegate()
        let bundleIdentifier = Bundle.main.bundleIdentifier ?? "ai.sakhafoundation.app.tests"

        #expect(delegate._test_wakeRefreshTaskIdentifier() == "\(bundleIdentifier).bgrefresh")
    }
}
