import AppKit

struct Target: Decodable {
    let key, path, version: String
    let existing, helper: Bool
}
let app = NSApplication.shared
app.setActivationPolicy(.regular)
app.activate(ignoringOtherApps: true)
func ask(_ title: String, _ detail: String, _ buttons: [String]) -> Int {
    let alert = NSAlert()
    alert.messageText = title
    alert.informativeText = detail
    for button in buttons { alert.addButton(withTitle: button) }
    return alert.runModal().rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue
}
func run(_ target: Target? = nil, _ updater: Bool = false) throws -> [String] {
    let task = Process()
    let pipe = Pipe()
    let launcher = Bundle.main.resourceURL!.appendingPathComponent("T3DotCode.command")
    task.executableURL = URL(fileURLWithPath: "/bin/bash")
    task.arguments = [launcher.path, target == nil ? "--native-list" : "--native"]
    var env = ProcessInfo.processInfo.environment
    env["PATH"] = "/usr/bin:/bin:/usr/sbin:/sbin"
    env["T3DOT_TARGET"] = target?.key
    env["T3DOT_VERSION"] = target?.version
    env["T3DOT_UPDATER"] = updater ? "yes" : "no"
    task.environment = env
    task.standardOutput = pipe
    task.standardError = pipe
    task.standardInput = FileHandle.nullDevice
    let panel = NSPanel(contentRect: NSRect(x:0,y:0,width:410,height:88), styleMask:[.titled], backing:.buffered, defer:false)
    panel.title = "T3DotCode Setup"
    let label = NSTextField(labelWithString: target == nil ? "Finding T3 Code…" : "Preparing T3DotCode…")
    label.frame = NSRect(x:20,y:46,width:370,height:22)
    let bar = NSProgressIndicator(frame:NSRect(x:20,y:22,width:370,height:16))
    bar.startAnimation(nil)
    panel.contentView?.addSubview(label)
    panel.contentView?.addSubview(bar)
    panel.center()
    panel.makeKeyAndOrderFront(nil)
    defer { panel.orderOut(nil) }
    var output = Data()
    try task.run()
    DispatchQueue.global().async {
        while true {
            let chunk = pipe.fileHandleForReading.availableData
            if chunk.isEmpty { break }
            DispatchQueue.main.async {
                output.append(chunk)
                if let line = String(decoding:chunk, as:UTF8.self).split(separator:"\n").last, !line.hasPrefix("T3") {
                    label.stringValue = String(line)
                }
            }
        }
        task.waitUntilExit()
        DispatchQueue.main.async { app.stopModal() }
    }
    app.runModal(for:panel)
    let lines = String(decoding:output,as:UTF8.self).components(separatedBy:"\n")
    if task.terminationStatus != 0 {
        _ = ask("Setup stopped", lines.last(where:{!$0.isEmpty}) ?? "Could not run setup.", ["Close"])
        exit(1)
    }
    return lines
}
do {
    let targets = try run().filter{$0.hasPrefix("T3APP ")}.map {
        try JSONDecoder().decode(Target.self, from:Data($0.dropFirst(6).utf8))
    }
    if targets.isEmpty {
        _ = ask("No compatible T3 Code installation found", "Install T3 Code in Applications first.", ["Close"])
        exit(0)
    }
    for target in targets {
        let buttons = target.helper ? ["Install"] : ["Install with updates","Install only"]
        let answer = ask("Install T3DotCode for \(target.version)?", target.path + (target.helper ? "" : "\n\nIn-app updates use a local sign-in helper."), buttons + [targets.count > 1 ? "Skip" : "Cancel"])
        if answer >= buttons.count || answer < 0 { continue }
        let result = try run(target, !target.helper && answer == 0)
        guard let path = result.first(where:{$0.hasPrefix("T3DONE ")}) else { throw CocoaError(.fileReadUnknown) }
        let folder = String(path.dropFirst(7))
        if ask("T3DotCode is installed", "In T3 Code, choose View → Use Custom Frontend and select this folder. Review the trust prompt.\n\n" + folder, ["Copy folder path","Done"]) == 0 {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(folder, forType:.string)
        }
        break
    }
} catch {
    _ = ask("Setup stopped",error.localizedDescription,["Close"])
    exit(1)
}
