import AppIntents
import SwiftUI
import WidgetKit

// The Recent songs widget for the Home Screen: the songs changed last, each a block in its color with the
// newest one's waveform, from what the app writes to the App Group (src/core/widget.ts, SongFilesModule
// `updateRecentSongs`), and a button that records a new idea (RecordIdeaIntent). Tapping a song opens it
// (tinpan://song/<id>). It decides nothing: which songs, in what order, what's under each title and how tall
// the waveform's bars are is worked out in TypeScript.

struct RecentSong: Decodable, Identifiable {
  let id: String
  let title: String
  let line: String
  let status: String
  /// "#RRGGBB". Missing in a file an older Tinpan wrote, until the app next lists its songs.
  let color: String?
}

/// The newest song's waveform, bars from 0 to 1, for each size (src/core/widget.ts `WIDGET_BARS`).
struct RecentWave: Decodable {
  let small: [Double]
  let medium: [Double]
  let large: [Double]
}

private struct RecentFile: Decodable {
  let songs: [RecentSong]
  let wave: RecentWave?
}

struct RecentSongsEntry: TimelineEntry {
  let date: Date
  let songs: [RecentSong]
  let wave: RecentWave?
}

struct RecentSongsProvider: TimelineProvider {
  static func read() -> RecentSongsEntry {
    // RecordIdeaIntent.swift is compiled into this extension too, so its group id is the one used here.
    guard let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: RecordIdeaRequest.appGroup)?
      .appendingPathComponent("Widget", isDirectory: true)
      .appendingPathComponent("recent-songs.json"),
      let data = try? Data(contentsOf: url),
      let file = try? JSONDecoder().decode(RecentFile.self, from: data)
    else { return RecentSongsEntry(date: Date(), songs: [], wave: nil) }
    return RecentSongsEntry(date: Date(), songs: file.songs, wave: file.wave)
  }

  /// What the widget gallery shows before there are any songs.
  func placeholder(in context: Context) -> RecentSongsEntry {
    RecentSongsEntry(
      date: Date(),
      songs: [RecentSong(id: "", title: "Porch Light", line: "Leave the porch light on for me", status: "writing", color: nil)],
      wave: RecentWave(small: Self.sampleBars(14), medium: Self.sampleBars(26), large: Self.sampleBars(58))
    )
  }

  private static func sampleBars(_ count: Int) -> [Double] {
    let shape: [Double] = [0.4, 0.72, 0.55, 0.9, 0.62, 1, 0.48, 0.8, 0.58, 0.36, 0.66, 0.5]
    return (0..<count).map { shape[$0 % shape.count] }
  }

  func getSnapshot(in context: Context, completion: @escaping (RecentSongsEntry) -> Void) {
    let entry = Self.read()
    completion(entry.songs.isEmpty && context.isPreview ? placeholder(in: context) : entry)
  }

  // The app asks for a new timeline whenever the songs change, so this one never needs to expire.
  func getTimeline(in context: Context, completion: @escaping (Timeline<RecentSongsEntry>) -> Void) {
    completion(Timeline(entries: [Self.read()], policy: .never))
  }
}

/// The app's colors (src/ui/theme.ts), which tests/widgetSwift.test.ts keeps the same as here.
private enum Palette {
  static let onTrack = Color(rgb: 0x1C1420)
  static let recordOnTrack = Color(rgb: 0xFF5A4C)
  static let ember = Color(rgb: 0xFF8F63)
  static func bg(_ dark: Bool) -> Color { Color(rgb: dark ? 0x141216 : 0xFFFFFF) }
  static func ink(_ dark: Bool) -> Color { Color(rgb: dark ? 0xF3EFEA : 0x16130F) }
  static func inkSoft(_ dark: Bool) -> Color { Color(rgb: dark ? 0xB4ACA5 : 0x59524A) }
  static func record(_ dark: Bool) -> Color { Color(rgb: dark ? 0xFF5A4C : 0xD9362B) }
}

/// The app's default font, added to this extension by plugins/withWidgetExtension.js. It grows with the
/// phone's text size like the app's words do, up to the limit `RecentSongsView` sets so they fit.
private enum Face {
  static func bold(_ size: CGFloat) -> Font { .custom("FamiljenGrotesk-Bold", size: size, relativeTo: .body) }
  static func regular(_ size: CGFloat) -> Font { .custom("FamiljenGrotesk-Regular", size: size, relativeTo: .body) }
}

struct RecentSongsView: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetRenderingMode) private var rendering
  @Environment(\.showsWidgetContainerBackground) private var hasBackground
  @Environment(\.colorScheme) private var scheme
  let entry: RecentSongsEntry

  private static let gap: CGFloat = 6

  /// A tinted or clear Home Screen, where iOS replaces every color and keeps only how see-through each
  /// thing is. Dark words on a solid block would be lost there, so blocks are see-through and words white.
  private var tinted: Bool { rendering != .fullColor }
  private var dark: Bool { scheme == .dark }
  private var newest: RecentSong? { entry.songs.first }
  private var others: ArraySlice<RecentSong> { entry.songs.dropFirst() }

  var body: some View {
    Group {
      switch family {
      case .systemSmall: small
      case .systemLarge: large
      default: medium
      }
    }
    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    .containerBackground(for: .widget) {
      if family == .systemSmall, let newest { color(newest) } else { Palette.bg(dark) }
    }
  }

  // The whole widget is the newest song's block, and one tap target (`widgetURL`) but for the record button.
  private var small: some View {
    ZStack(alignment: .bottomTrailing) {
      Group {
        if let newest {
          VStack(alignment: .leading, spacing: 3) {
            words(newest, title: 19, lines: 2)
            waveform(entry.wave?.small, height: 40).padding(.trailing, 50)
          }
        } else {
          nothingYet
        }
      }
      .padding(14)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      Button(intent: RecordIdeaIntent()) {
        Circle()
          .fill(tinted ? Color.white.opacity(0.36) : Palette.onTrack)
          .frame(width: 44, height: 44)
          .overlay { Circle().fill(tinted ? Color.white : Palette.recordOnTrack).frame(width: 16, height: 16) }
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Record an idea")
      .padding(12)
    }
    .background {
      // In StandBy iOS takes the widget's background away and leaves black, which the dark words need a block on.
      if !hasBackground, !tinted {
        RoundedRectangle(cornerRadius: 24, style: .continuous).fill(newest.map(color) ?? Palette.bg(dark))
      }
    }
    .widgetURL(newest.map(Self.url))
  }

  private var medium: some View {
    HStack(spacing: Self.gap) {
      newestBlock(title: 18, bars: entry.wave?.medium, height: 38)
      VStack(spacing: Self.gap) {
        ForEach(others.prefix(2)) { block($0, line: false, height: .infinity) }
        recordBar(height: 44, fills: others.isEmpty)
      }
    }
    .padding(8)
  }

  private var large: some View {
    VStack(spacing: Self.gap) {
      newestBlock(title: 22, bars: entry.wave?.large, height: 56)
      ForEach(others.prefix(3)) { block($0, line: true, height: 46) }
      recordBar(height: 48, fills: false)
    }
    .padding(8)
  }

  private var nothingYet: some View {
    Text("Songs you work on show up here.")
      .font(Face.regular(15))
      .foregroundStyle(tinted ? Color.white : Palette.inkSoft(dark))
  }

  @ViewBuilder private func newestBlock(title: CGFloat, bars: [Double]?, height: CGFloat) -> some View {
    if let newest {
      Link(destination: Self.url(newest)) {
        VStack(alignment: .leading, spacing: 3) {
          words(newest, title: title, lines: 2)
          waveform(bars, height: height)
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(fill(newest, tint: 0.24), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
      }
    } else {
      nothingYet.padding(12).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
  }

  /// One of the songs after the newest.
  private func block(_ song: RecentSong, line: Bool, height: CGFloat) -> some View {
    Link(destination: Self.url(song)) {
      VStack(alignment: .leading, spacing: 0) {
        words(song, title: 15, lines: line ? 1 : 0, lineSize: 12)
      }
      .padding(.horizontal, 12)
      .frame(maxWidth: .infinity, maxHeight: height, alignment: .leading)
      .background(fill(song, tint: 0.12), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
    }
  }

  /// A song's title and, with `lines` for it, what the app put under it.
  @ViewBuilder private func words(_ song: RecentSong, title: CGFloat, lines: Int, lineSize: CGFloat = 13) -> some View {
    Text(song.title)
      .font(Face.bold(title))
      .foregroundStyle(onBlock)
      .lineLimit(1)
    if lines > 0, !song.line.isEmpty {
      Text(song.line)
        .font(Face.regular(lineSize))
        .foregroundStyle(onBlock.opacity(0.85))
        .lineLimit(lines)
    }
  }

  /// The bars at the bottom of the newest song's block, as tall as `height` when the words leave room. Nothing without a recording.
  @ViewBuilder private func waveform(_ bars: [Double]?, height: CGFloat) -> some View {
    if let bars, !bars.isEmpty {
      Waveform(bars: bars)
        .fill(onBlock)
        .frame(maxHeight: height)
        .padding(.top, 3)
        .frame(maxHeight: .infinity, alignment: .bottom)
        .accessibilityHidden(true)
    }
  }

  private func recordBar(height: CGFloat, fills: Bool) -> some View {
    Button(intent: RecordIdeaIntent()) {
      HStack(spacing: 8) {
        Circle().fill(tinted ? Color.white : Palette.record(dark)).frame(width: 12, height: 12)
        Text("Record an idea")
          .font(Face.bold(15))
          .foregroundStyle(tinted ? Color.white : Palette.bg(dark))
          .lineLimit(1)
          .minimumScaleFactor(0.8)
      }
      .padding(.horizontal, 8)
      .frame(maxWidth: .infinity, minHeight: height, maxHeight: fills ? .infinity : height)
      .background(tinted ? Color.white.opacity(0.36) : Palette.ink(dark), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private var onBlock: Color { tinted ? .white : Palette.onTrack }

  private func color(_ song: RecentSong) -> Color {
    song.color.flatMap { UInt32($0.dropFirst(), radix: 16) }.map(Color.init(rgb:)) ?? Palette.ember
  }

  private func fill(_ song: RecentSong, tint: Double) -> Color {
    tinted ? Color.white.opacity(tint) : color(song)
  }

  private static func url(_ song: RecentSong) -> URL {
    URL(string: "tinpan://song/\(song.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? song.id)")!
  }
}

/// Rounded bars spread over the width, around the middle.
private struct Waveform: Shape {
  let bars: [Double]

  func path(in rect: CGRect) -> Path {
    var path = Path()
    let step = rect.width / CGFloat(max(1, bars.count))
    let width = min(4, step * 0.6)
    for (index, bar) in bars.enumerated() {
      let height = max(width, rect.height * CGFloat(bar))
      let frame = CGRect(x: rect.minX + CGFloat(index) * step, y: rect.midY - height / 2, width: width, height: height)
      path.addRoundedRect(in: frame, cornerSize: CGSize(width: width / 2, height: width / 2))
    }
    return path
  }
}

private extension Color {
  init(rgb: UInt32) {
    self.init(.sRGB, red: Double((rgb >> 16) & 0xFF) / 255, green: Double((rgb >> 8) & 0xFF) / 255, blue: Double(rgb & 0xFF) / 255)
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
    // The blocks run close to the edges, with their own padding.
    .contentMarginsDisabled()
  }
}
