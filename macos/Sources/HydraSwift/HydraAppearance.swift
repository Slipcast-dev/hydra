import SwiftUI

struct HydraPalette {
    let dark: Bool
    var bg: Color { color(dark ? 0x111114 : 0xf6f6f8) }
    var surface: Color { color(dark ? 0x18181d : 0xffffff) }
    var hover: Color { color(dark ? 0x222229 : 0xefeff3) }
    var border: Color { color(dark ? 0x2b2b34 : 0xdcdce2) }
    var fg: Color { color(dark ? 0xf4f4f5 : 0x18181b) }
    var muted: Color { color(dark ? 0xa1a1aa : 0x63636e) }
    var accent: Color { color(dark ? 0xffffff : 0x18181b) }
    var accentFG: Color { color(dark ? 0x111114 : 0xffffff) }
    var success: Color { color(dark ? 0x4ade80 : 0x16a34a) }
    var error: Color { color(dark ? 0xf87171 : 0xdc2626) }

    private func color(_ value: Int) -> Color {
        Color(.sRGB, red: Double((value >> 16) & 255) / 255, green: Double((value >> 8) & 255) / 255,
              blue: Double(value & 255) / 255, opacity: 1)
    }
}

struct HydraButton: ButtonStyle {
    enum Kind { case primary, secondary, outline }
    var palette: HydraPalette
    var kind: Kind = .secondary
    var fullWidth = false

    func makeBody(configuration: Configuration) -> some View {
        HydraButtonLabel(configuration: configuration, palette: palette, kind: kind, fullWidth: fullWidth)
    }
}

private struct HydraButtonLabel: View {
    let configuration: ButtonStyle.Configuration
    let palette: HydraPalette
    let kind: HydraButton.Kind
    let fullWidth: Bool
    @Environment(\.isEnabled) private var enabled
    @State private var hovering = false

    var body: some View {
        configuration.label
            .font(.system(size: kind == .primary ? 13 : 12, weight: kind == .primary ? .semibold : .regular))
            .foregroundStyle(kind == .primary ? palette.accentFG : kind == .outline && !hovering ? palette.muted : palette.fg)
            .padding(.horizontal, kind == .primary ? 16 : kind == .secondary ? 12 : 10)
            .frame(height: kind == .primary ? (fullWidth ? 39 : 35) : kind == .secondary ? 29 : 25)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .background(kind == .primary ? palette.accent :
                            hovering ? palette.hover : kind == .secondary ? palette.surface : .clear,
                        in: RoundedRectangle(cornerRadius: 8))
            .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(kind == .primary ? palette.accent : palette.border, lineWidth: 1) }
            .opacity(!enabled ? 0.5 : configuration.isPressed ? 0.8 : hovering && kind == .primary ? 0.9 : 1)
            .onHover { hovering = $0 }
    }
}

struct HydraLogo: View {
    let color: Color
    private let solid: [(CGFloat, CGFloat, CGFloat, CGFloat)] = [
        (0,0,10,20),(20,0,10,20),(10,10,10,10),(0,20,10,5),(20,20,10,5),
        (40,10,10,5),(50,10,10,10),(60,10,10,5),(50,20,10,5),
        (80,0,10,20),(90,0,10,5),(100,5,10,5),(80,20,20,5),
        (120,0,10,20),(130,0,10,5),(140,0,10,10),(130,10,10,5),(140,15,10,5),(120,20,10,5),(140,20,10,5),
        (160,5,10,15),(170,0,10,5),(170,10,10,5),(180,5,10,15),(160,20,10,5),(180,20,10,5)
    ]
    var body: some View {
        Canvas { ctx, _ in
            for (x,y,w,h) in solid { ctx.fill(Path(CGRect(x: x,y: y,width: w,height: h)), with: .color(color)) }
            for (x,y) in [(40,0),(60,0),(100,10)] {
                for dx in [0.0, 5.0] { for dy in [0.0, 5.0] {
                    for offset in [0.0, 2.5] {
                        ctx.fill(Path(CGRect(x: Double(x) + dx + offset, y: Double(y) + dy + offset,
                                             width: 2.5, height: 2.5)), with: .color(color.opacity(0.65)))
                    }
                } }
            }
        }.frame(width: 190, height: 30).accessibilityLabel("HYDRA")
    }
}

struct HydraSpinner: View {
    let palette: HydraPalette
    var size: CGFloat = 14
    @State private var turn = false
    var body: some View {
        ZStack {
            Circle().strokeBorder(palette.border, lineWidth: 2)
            Circle().trim(from: 0, to: 0.24).stroke(palette.fg, lineWidth: 2).rotationEffect(.degrees(turn ? 360 : 0))
        }.frame(width: size, height: size).accessibilityHidden(true)
            .onAppear { withAnimation(.linear(duration: 0.8).repeatForever(autoreverses: false)) { turn = true } }
    }
}
