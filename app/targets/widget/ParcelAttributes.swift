import ActivityKit
import Foundation

// UNTESTED SCAFFOLD. This file must exist, unchanged, in BOTH the widget target and the app's
// native module (modules/parcel-live-activity/ios). The struct names and fields must match the
// JSON the server sends in `content-state` (backend/src/live.js: status, statusText, eta).
struct ParcelAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var status: String
    var statusText: String
    var eta: String?
  }
  var name: String
}
