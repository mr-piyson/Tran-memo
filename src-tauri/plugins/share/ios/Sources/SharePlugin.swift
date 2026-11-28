import Foundation
import Tauri
import UIKit

private struct ShareTextArgs: Decodable {
  let title: String
  let text: String
}

private struct ShareFileArgs: Decodable {
  let title: String
  let path: String
}

class SharePlugin: Plugin {
  @objc public func shareText(_ invoke: Invoke) throws {
    let args: ShareTextArgs
    do {
      args = try invoke.parseArgs(ShareTextArgs.self)
    } catch {
      invoke.reject("Invalid share data")
      return
    }
    guard !args.text.isEmpty else {
      invoke.reject("Nothing to share")
      return
    }

    DispatchQueue.main.async {
      guard
        let window = UIApplication.shared.connectedScenes
          .compactMap({ $0 as? UIWindowScene })
          .flatMap({ $0.windows })
          .first(where: { $0.isKeyWindow })
      else {
        invoke.reject("Sharing is unavailable")
        return
      }

      guard let presenter = window.rootViewController else {
        invoke.reject("Sharing is unavailable")
        return
      }

      let sheet = UIActivityViewController(activityItems: [args.text], applicationActivities: nil)
      sheet.popoverPresentationController?.sourceView = window
      presenter.present(sheet, animated: true) {
        invoke.resolve()
      }
    }
  }

  @objc public func shareFile(_ invoke: Invoke) throws {
    let args: ShareFileArgs
    do {
      args = try invoke.parseArgs(ShareFileArgs.self)
    } catch {
      invoke.reject("Invalid share data")
      return
    }
    guard !args.path.isEmpty else {
      invoke.reject("Missing file to share")
      return
    }

    DispatchQueue.main.async {
      guard
        let window = UIApplication.shared.connectedScenes
          .compactMap({ $0 as? UIWindowScene })
          .flatMap({ $0.windows })
          .first(where: { $0.isKeyWindow }),
        let presenter = window.rootViewController
      else {
        invoke.reject("Sharing is unavailable")
        return
      }

      let url = URL(fileURLWithPath: args.path)
      let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
      sheet.popoverPresentationController?.sourceView = window
      presenter.present(sheet, animated: true) {
        invoke.resolve()
      }
    }
  }
}

@_cdecl("init_plugin_share")
public func initPlugin() -> Plugin {
  return SharePlugin()
}
