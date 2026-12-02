import AppKit
import SwiftUI
import HydraCore

struct ContentView: View {
    @Bindable var model: HydraModel
    @Environment(\.colorScheme) private var scheme
    @FocusState private var inputFocused: Bool
    @FocusState private var choicesFocused: Bool
    private var ui: HydraPalette { HydraPalette(dark: scheme == .dark) }

    var body: some View {
        VStack(spacing: 0) {
            topbar
            ScrollView {
                VStack(spacing: 16) {
                    if model.screen != .picking { hero }
                    switch model.screen {
                    case .input: input
                    case .probing: probing
                    case .picking: picking
                    case .downloading: downloading
                    case .done: done
                    case .error: error
                    }
                }.padding(.horizontal, 24).padding(.top, 20).padding(.bottom, 24)
            }
            if let update = model.updateBanner {
                HStack(spacing: 8) {
                    if model.updateBusy { HydraSpinner(palette: ui, size: 12) }
                    Text(update).font(.system(size: 12))
                }
                .frame(maxWidth: .infinity).padding(.vertical, 6)
                .background(ui.surface)
                .overlay(alignment: .top) { borderLine }
            }
        }
        .font(.system(size: 13))
        .foregroundStyle(ui.fg)
        .background(ui.bg)
        .ignoresSafeArea(.container, edges: .top)
        .frame(minWidth: 460, minHeight: 540)
        .onAppear { inputFocused = model.screen == .input }
        .onChange(of: model.screen) { _, screen in
            inputFocused = screen == .input
            choicesFocused = screen == .picking
        }
        .onKeyPress(.escape) { model.back(); return model.screen == .input ? .ignored : .handled }
    }

    private var borderLine: some View { Rectangle().fill(ui.border).frame(height: 1) }

    private var topbar: some View {
        ZStack {
            Rectangle().fill(ui.bg).gesture(WindowDragGesture()).accessibilityHidden(true)
            ZStack {
                HStack {
                    if model.screen != .input {
                        Button("← Назад") { model.back() }.buttonStyle(HydraButton(palette: ui, kind: .outline))
                    }
                    Spacer()
                    Button("Тема: " + themeName) { model.cycleTheme() }
                        .buttonStyle(HydraButton(palette: ui, kind: .outline))
                }
            }.padding(.leading, 82).padding(.trailing, 14)
        }.frame(height: 44).overlay(alignment: .bottom) { borderLine }
    }

    private var themeName: String {
        switch model.settings.themeMode { case .auto: return "Авто"; case .light: return "Светлая"; case .dark: return "Тёмная" }
    }

    private var hero: some View {
        VStack(spacing: 4) {
            HydraLogo(color: ui.fg).padding(.bottom, 4)
            Text("Загрузчик медиа · 1800+ платформ").font(.system(size: 13, weight: .medium)).frame(height: 19)
            Text("YouTube · X · Instagram · Threads · TikTok · Vimeo").font(.system(size: 12))
                .foregroundStyle(ui.muted).frame(height: 17)
        }.padding(.top, 4).frame(maxWidth: .infinity)
    }

    private var input: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Text("❯").fontWeight(.bold).foregroundStyle(ui.muted)
                ZStack(alignment: .leading) {
                    if model.input.isEmpty {
                        Text("Вставьте ссылку на видео...").foregroundStyle(ui.muted)
                            .allowsHitTesting(false).accessibilityHidden(true)
                    }
                    TextField("", text: $model.input)
                        .textFieldStyle(.plain).autocorrectionDisabled().focused($inputFocused)
                        .accessibilityLabel("Вставьте ссылку на видео…")
                        .onSubmit { model.analyze() }
                }
                Button("Скачать") { model.analyze() }
                    .buttonStyle(HydraButton(palette: ui, kind: .primary))
                    .disabled(model.isBusy || model.appUpdateInstalling)
            }.padding(.leading, 12).padding([.top, .bottom, .trailing], 4)
                .background(ui.surface, in: RoundedRectangle(cornerRadius: 10))
                .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(inputFocused ? ui.accent : ui.border, lineWidth: 1) }

            if let warning = model.error {
                Text(warning).font(.system(size: 12)).foregroundStyle(ui.error)
            }
            if let link = model.inputClipboard, model.input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                HStack(spacing: 10) {
                    (Text("Найдена ссылка в буфере: ").foregroundColor(ui.muted)
                     + Text(link).fontWeight(.medium))
                        .font(.system(size: 12)).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                    Button("Вставить") { model.input = link; inputFocused = true }
                        .buttonStyle(HydraButton(palette: ui))
                }.padding(.horizontal, 12).padding(.vertical, 8)
                    .background(ui.surface, in: RoundedRectangle(cornerRadius: 10))
                    .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(ui.border, style: StrokeStyle(lineWidth: 1, dash: [3, 3])) }
            }
            HStack(spacing: 10) {
                Button { model.openFolder() } label: {
                    HStack(spacing: 6) {
                        Text("Папка:").foregroundStyle(ui.muted)
                        Text(shortPath(model.settings.outDir, maximum: 48)).font(.system(size: 12, design: .monospaced))
                            .lineLimit(1).truncationMode(.tail)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }.buttonStyle(.plain).font(.system(size: 12)).help("Открыть папку сохранения")
                Button("Сменить") { model.pickFolder() }.buttonStyle(HydraButton(palette: ui))
            }.padding(.horizontal, 12).padding(.vertical, 8).modifier(Surface(palette: ui))

            if let history = model.settings.history, !history.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    section("Недавние")
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(Array(history.prefix(6).enumerated()), id: \.offset) { _, link in historyRow(link) }
                    }
                }
            }
        }.frame(maxWidth: .infinity)
    }

    private func historyRow(_ link: String) -> some View {
        HStack(spacing: 10) {
            Button {
                model.input = link; model.analyze()
            } label: {
                HStack(spacing: 8) {
                    Text(platform(link)).font(.system(size: 11, weight: .semibold)).foregroundStyle(ui.muted)
                    Text(link).font(.system(size: 12, design: .monospaced)).lineLimit(1)
                }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }.buttonStyle(.plain)
            Button("Открыть") { model.input = link; model.analyze() }.buttonStyle(HydraButton(palette: ui))
        }.padding(.horizontal, 10).padding(.vertical, 8).modifier(Surface(palette: ui, radius: 8))
    }

    private var probing: some View {
        card {
            Text(model.input).font(.system(size: 12, design: .monospaced)).lineLimit(1)
                .foregroundStyle(ui.muted).padding(.horizontal, 10).padding(.vertical, 4)
                .overlay { RoundedRectangle(cornerRadius: 6).strokeBorder(ui.border, lineWidth: 1) }
            HStack(spacing: 8) { HydraSpinner(palette: ui); Text(model.status) }
            Button("Отмена") { model.cancel() }.buttonStyle(HydraButton(palette: ui))
        }
    }

    private var picking: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let video = model.video {
                HStack(spacing: 12) {
                    if let thumbnail = video.thumbnail.flatMap(Downloader.validURL), thumbnail.scheme == "https" {
                        AsyncImage(url: thumbnail) { phase in
                            if let image = phase.image {
                                image.resizable().scaledToFill().frame(width: 112, height: 63)
                                    .clipped().clipShape(.rect(cornerRadius: 6)).accessibilityLabel("Обложка видео")
                            }
                        }
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        Text(video.title).font(.system(size: 13, weight: .semibold)).lineLimit(2)
                        Text(subtitle(video)).font(.system(size: 12)).foregroundStyle(ui.muted).lineLimit(1)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }.padding(12).modifier(Surface(palette: ui))
            }
            section("Выберите формат")
            ScrollView {
                VStack(spacing: 2) {
                    ForEach(model.choices) { choice in
                        ChoiceRow(choice: choice, selected: model.selection == choice.id, palette: ui)
                            .onTapGesture(count: 2) { model.selection = choice.id; model.download() }
                            .onTapGesture { model.selection = choice.id }
                            .accessibilityAddTraits(.isButton)
                            .accessibilityAction { model.selection = choice.id }
                    }
                }.padding(4)
            }
            .scrollBounceBehavior(.basedOnSize)
            .frame(height: min(220, CGFloat(model.choices.count) * 35 + 8))
            .modifier(Surface(palette: ui)).focusable().focusEffectDisabled().focused($choicesFocused)
            .onKeyPress(.upArrow) { model.moveSelection(-1); return .handled }
            .onKeyPress(.downArrow) { model.moveSelection(1); return .handled }
            .onKeyPress(.return) { model.download(); return .handled }
            Button("Скачать") { model.download() }
                .buttonStyle(HydraButton(palette: ui, kind: .primary, fullWidth: true)).disabled(!model.canDownload)
        }.frame(maxWidth: .infinity)
    }

    private var downloading: some View {
        card {
            Text(model.downloadTitle).fontWeight(.semibold).lineLimit(1)
            HStack(spacing: 10) {
                if let progress = model.progress {
                    GeometryReader { proxy in
                        ZStack(alignment: .leading) {
                            Capsule().fill(ui.bg)
                            Capsule().fill(ui.accent).frame(width: proxy.size.width * CGFloat(progress))
                        }.overlay { Capsule().strokeBorder(ui.border, lineWidth: 1) }
                    }.frame(height: 8)
                } else {
                    ProgressView().progressViewStyle(.linear).tint(ui.accent)
                        .frame(maxWidth: .infinity).accessibilityLabel("Загрузка")
                }
                Text(model.progress.map { "\(Int(($0 * 100).rounded()))%" } ?? "…")
                    .font(.system(size: 12, design: .monospaced)).monospacedDigit().frame(minWidth: 38, alignment: .trailing)
            }
            HStack(spacing: 8) {
                if model.detail.isEmpty { HydraSpinner(palette: ui) }
                Text(model.detail.isEmpty ? model.status : model.detail)
                    .font(.system(size: 12)).foregroundStyle(ui.muted).monospacedDigit()
            }
            Button("Отмена") { model.cancel() }.buttonStyle(HydraButton(palette: ui))
        }
    }

    private var done: some View {
        card {
            Text("✓ Готово!").font(.system(size: 16, weight: .bold)).foregroundStyle(ui.success)
            Text("Файл сохранён в:").foregroundStyle(ui.muted)
            Text(shortPath(model.lastFile?.path ?? "", maximum: 60))
                .font(.system(size: 12, design: .monospaced)).textSelection(.enabled)
                .padding(.horizontal, 10).padding(.vertical, 6)
                .background(ui.bg, in: RoundedRectangle(cornerRadius: 6))
                .overlay { RoundedRectangle(cornerRadius: 6).strokeBorder(ui.border, lineWidth: 1) }
            HStack(spacing: 10) {
                Button("Показать в папке") { model.reveal() }.buttonStyle(HydraButton(palette: ui))
                Button("Скачать ещё") { model.reset() }.buttonStyle(HydraButton(palette: ui, kind: .primary))
            }
        }
    }

    private var error: some View {
        card {
            Text("✗ Ошибка").font(.system(size: 15, weight: .bold)).foregroundStyle(ui.error)
            Text(model.error ?? "Неизвестная ошибка.").textSelection(.enabled)
            Button("Попробовать снова") { model.retry() }.buttonStyle(HydraButton(palette: ui, kind: .primary))
        }
    }

    private func card<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        VStack(spacing: 14, content: content).padding(20).multilineTextAlignment(.center)
            .frame(maxWidth: .infinity).modifier(Surface(palette: ui))
    }

    private func section(_ title: String) -> some View {
        Text(title.uppercased()).font(.system(size: 11)).tracking(0.88)
            .foregroundStyle(ui.muted).padding(.top, 4)
    }

    private func shortPath(_ value: String, maximum: Int) -> String {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        let pretty = value.hasPrefix(home + "/") ? "~" + value.dropFirst(home.count) : value
        guard pretty.count > maximum else { return pretty }
        let ext = pretty.range(of: #"\.\w{1,5}$"#, options: .regularExpression).map { String(pretty[$0]) } ?? ""
        return String(pretty.prefix(maximum - ext.count - 1)) + "…" + ext
    }

    private func subtitle(_ video: Video) -> String {
        var items = [platform(model.input)]
        if let duration = video.duration, duration.isFinite, duration >= 0, duration < 1e8 {
            let t = Int(duration.rounded())
            items.append(t < 3600 ? String(format: "%d:%02d", t / 60, t % 60)
                         : String(format: "%d:%02d:%02d", t / 3600, t / 60 % 60, t % 60))
        }
        if let uploader = video.uploader, !uploader.isEmpty { items.append(uploader) }
        return items.joined(separator: " · ")
    }

    private func platform(_ link: String) -> String {
        guard let host = URL(string: link)?.host?.lowercased() else { return "Неизвестный сайт" }
        let known: [(String, String)] = [
            ("youtube.com","YouTube"),("youtu.be","YouTube"),("x.com","X / Twitter"),("twitter.com","X / Twitter"),
            ("instagram.com","Instagram"),("threads.net","Threads"),("threads.com","Threads"),("tiktok.com","TikTok"),
            ("vimeo.com","Vimeo"),("twitch.tv","Twitch"),("reddit.com","Reddit"),("facebook.com","Facebook"),("fb.watch","Facebook")
        ]
        return known.first { host == $0.0 || host.hasSuffix("." + $0.0) }?.1 ?? host
    }
}

private struct Surface: ViewModifier {
    let palette: HydraPalette
    var radius: CGFloat = 10
    func body(content: Content) -> some View {
        content.background(palette.surface, in: RoundedRectangle(cornerRadius: radius))
            .overlay { RoundedRectangle(cornerRadius: radius).strokeBorder(palette.border, lineWidth: 1).allowsHitTesting(false) }
    }
}

private struct ChoiceRow: View {
    let choice: Choice
    let selected: Bool
    let palette: HydraPalette
    @State private var hovering = false
    var body: some View {
        Text((choice.id == "mp3" ? "♪ " : "▶ ") + choice.label)
            .foregroundStyle(selected ? palette.accentFG : palette.fg)
            .fontWeight(selected ? .semibold : .regular)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 10).frame(height: 33)
            .background(selected ? palette.accent : hovering ? palette.hover : .clear, in: RoundedRectangle(cornerRadius: 6))
            .contentShape(Rectangle()).onHover { hovering = $0 }
            .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
