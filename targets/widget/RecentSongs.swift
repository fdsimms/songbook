import AppIntents
import SwiftUI
import WidgetKit

// The Recent songs widget for the Home Screen: the songs changed last, from what the app writes to the
// App Group (src/core/widget.ts, SongFilesModule `updateRecentSongs`), and a button that records a new
// idea (RecordIdeaIntent). Tapping a song opens it (tinpan://song/<id>). It decides nothing: which songs,
// in what order, is worked out in TypeScript.

struct RecentSong: Decodable, Identifiable {
  let id: String
  let title: String
  let line: String
  let status: String
}

private struct RecentFile: Decodable {
  let songs: [RecentSong]
}

struct RecentSongsEntry: TimelineEntry {
  let date: Date
  let songs: [RecentSong]
}

struct RecentSongsProvider: TimelineProvider {
  static func read() -> [RecentSong] {
    // RecordIdeaIntent.swift is compiled into this extension too, so its group id is the one used here.
    guard let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: RecordIdeaRequest.appGroup)?
      .appendingPathComponent("Widget", isDirectory: true)
      .appendingPathComponent("recent-songs.json"),
      let data = try? Data(contentsOf: url),
      let file = try? JSONDecoder().decode(RecentFile.self, from: data)
    else { return [] }
    return file.songs
  }

  func placeholder(in context: Context) -> RecentSongsEntry {
    RecentSongsEntry(date: Date(), songs: [RecentSong(id: "", title: "Porch Light", line: "Leave the porch light on for me", status: "writing")])
  }

  func getSnapshot(in context: Context, completion: @escaping (RecentSongsEntry) -> Void) {
    let songs = Self.read()
    completion(songs.isEmpty && context.isPreview ? placeholder(in: context) : RecentSongsEntry(date: Date(), songs: songs))
  }

  // The app asks for a new timeline whenever the songs change, so this one never needs to expire.
  func getTimeline(in context: Context, completion: @escaping (Timeline<RecentSongsEntry>) -> Void) {
    completion(Timeline(entries: [RecentSongsEntry(date: Date(), songs: Self.read())], policy: .never))
  }
}

struct RecentSongsView: View {
  @Environment(\.widgetFamily) private var family
  let entry: RecentSongsEntry

  private var shown: [RecentSong] {
    Array(entry.songs.prefix(family == .systemSmall ? 1 : family == .systemMedium ? 2 : 4))
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack {
        Text("Recent songs").font(.caption).fontWeight(.semibold).foregroundStyle(.secondary)
        Spacer()
        Button(intent: RecordIdeaIntent()) {
          Image(systemName: "mic.fill").foregroundStyle(.white).padding(6).background(Circle().fill(Color.red))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Record an idea")
      }
      if shown.isEmpty {
        Text("Songs you work on show up here.").font(.footnote).foregroundStyle(.secondary)
      }
      ForEach(shown) { song in
        // A small widget is one tap target (`widgetURL` below); the larger ones take a link per song.
        if family == .systemSmall {
          row(song)
        } else {
          Link(destination: Self.url(song)) { row(song) }
        }
      }
      Spacer(minLength: 0)
    }
    .widgetURL(family == .systemSmall ? shown.first.map(Self.url) : nil)
    .containerBackground(.fill.tertiary, for: .widget)
  }

  private static func url(_ song: RecentSong) -> URL {
    URL(string: "tinpan://song/\(song.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? song.id)")!
  }

  private func row(_ song: RecentSong) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(song.title).font(.headline).lineLimit(family == .systemSmall ? 2 : 1)
      if !song.line.isEmpty {
        Text(song.line).font(.caption).italic().foregroundStyle(.secondary).lineLimit(family == .systemSmall ? 2 : 1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct RecentSongsWidget: Widget {
  static let kind = "com.fdsimms.tinpan.recent-songs"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: Self.kind, provider: RecentSongsProvider()) { entry in
      RecentSongsView(entry: entry)
    }
    .configurationDisplayName("Recent songs")
    .description("The songs you changed last, and a button to record an idea.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}
