import WidgetKit
import SwiftUI
import ActivityKit

// UNTESTED SCAFFOLD: build and test in Xcode on a real device before shipping.

// MARK: - Home-screen widget (fetches /api/widget itself every ~30 minutes)

struct WidgetPackage: Decodable, Identifiable {
  let id: Int
  let name: String
  let status: String
  let statusText: String?
}
private struct WidgetResponse: Decodable { let packages: [WidgetPackage] }
private struct SharedCreds: Decodable { let apiUrl: String; let userId: String; let token: String }

struct ParcelEntry: TimelineEntry {
  let date: Date
  let packages: [WidgetPackage]
}

struct ParcelProvider: TimelineProvider {
  // Same App Group the app writes to (src/widgetSync.ts) and the same key.
  static let group = "group.com.example.parcelpal"

  func placeholder(in context: Context) -> ParcelEntry {
    ParcelEntry(date: Date(), packages: [WidgetPackage(id: 1, name: "Package", status: "in_transit", statusText: "In transit")])
  }

  func getSnapshot(in context: Context, completion: @escaping (ParcelEntry) -> Void) {
    completion(placeholder(in: context))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<ParcelEntry>) -> Void) {
    let next = Calendar.current.date(byAdding: .minute, value: 30, to: Date())!
    func finish(_ packages: [WidgetPackage]) {
      completion(Timeline(entries: [ParcelEntry(date: Date(), packages: packages)], policy: .after(next)))
    }
    guard
      let raw = UserDefaults(suiteName: Self.group)?.string(forKey: "parcelpal"),
      let creds = try? JSONDecoder().decode(SharedCreds.self, from: Data(raw.utf8)),
      let url = URL(string: "\(creds.apiUrl)/api/widget")
    else { return finish([]) }

    var req = URLRequest(url: url)
    req.setValue(creds.userId, forHTTPHeaderField: "x-user-id")
    req.setValue("Bearer \(creds.token)", forHTTPHeaderField: "Authorization")
    URLSession.shared.dataTask(with: req) { data, _, _ in
      let decoded = data.flatMap { try? JSONDecoder().decode(WidgetResponse.self, from: $0) }
      finish(decoded?.packages ?? [])
    }.resume()
  }
}

private func color(for status: String) -> Color {
  switch status {
  case "out_for_delivery": return .orange
  case "exception": return .red
  case "delivered": return .green
  default: return .blue
  }
}

private func label(for status: String) -> String {
  switch status {
  case "out_for_delivery": return "Out for delivery"
  case "label_created": return "Label created"
  case "delivered": return "Delivered"
  case "exception": return "Exception"
  default: return "In transit"
  }
}

struct ParcelWidgetView: View {
  @Environment(\.widgetFamily) var family
  let entry: ParcelEntry

  var body: some View {
    if entry.packages.isEmpty {
      Text("No active packages").font(.footnote).foregroundColor(.secondary)
    } else {
      VStack(alignment: .leading, spacing: 6) {
        ForEach(entry.packages.prefix(family == .systemSmall ? 1 : 3)) { p in
          VStack(alignment: .leading, spacing: 1) {
            Text(p.name).font(.subheadline).bold().lineLimit(1)
            Text(label(for: p.status)).font(.caption).foregroundColor(color(for: p.status))
          }
        }
        Spacer(minLength: 0)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

struct ParcelHomeWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "ParcelHomeWidget", provider: ParcelProvider()) { entry in
      if #available(iOS 17.0, *) {
        ParcelWidgetView(entry: entry).containerBackground(.fill.tertiary, for: .widget)
      } else {
        ParcelWidgetView(entry: entry).padding()
      }
    }
    .configurationDisplayName("My packages")
    .description("Packages arriving soon.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

// MARK: - Live Activity (Lock Screen + Dynamic Island), updated by APNs pushes from the server

struct ParcelLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: ParcelAttributes.self) { context in
      VStack(alignment: .leading, spacing: 4) {
        Text(context.attributes.name).font(.headline).lineLimit(1)
        Text(label(for: context.state.status)).foregroundColor(color(for: context.state.status)).bold()
        Text(context.state.statusText).font(.caption).foregroundColor(.secondary).lineLimit(2)
      }
      .padding()
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.center) {
          VStack {
            Text(context.attributes.name).font(.headline).lineLimit(1)
            Text(label(for: context.state.status)).foregroundColor(color(for: context.state.status))
          }
        }
      } compactLeading: {
        Image(systemName: "shippingbox.fill")
      } compactTrailing: {
        Text(context.state.status == "out_for_delivery" ? "Today" : "…").font(.caption2)
      } minimal: {
        Image(systemName: "shippingbox.fill")
      }
    }
  }
}

@main
struct ParcelWidgetBundle: WidgetBundle {
  var body: some Widget {
    ParcelHomeWidget()
    ParcelLiveActivity()
  }
}
