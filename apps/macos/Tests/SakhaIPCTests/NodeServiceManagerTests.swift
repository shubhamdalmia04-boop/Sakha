import Foundation
import Testing
@testable import Sakha

@Suite(.serialized) struct NodeServiceManagerTests {
    @Test func `builds node service commands with current CLI shape`() async throws {
        try await TestIsolation.withUserDefaultsValues(["sakha.gatewayProjectRootPath": nil]) {
            let tmp = try makeTempDirForTests()
            CommandResolver.setProjectRoot(tmp.path)

            let sakhaPath = tmp.appendingPathComponent("node_modules/.bin/sakha")
            try makeExecutableForTests(at: sakhaPath)

            let start = NodeServiceManager._testServiceCommand(["start"])
            #expect(start == [sakhaPath.path, "node", "start", "--json"])

            let stop = NodeServiceManager._testServiceCommand(["stop"])
            #expect(stop == [sakhaPath.path, "node", "stop", "--json"])
        }
    }
}
