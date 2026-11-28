package app.tauri.share

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

@TauriPlugin
class SharePlugin(private val activity: Activity) : Plugin(activity) {

  @Command
  fun shareText(invoke: Invoke) {
    val args: JSObject = invoke.getArgs()
    val title = args.getString("title", "") ?: ""
    val text = args.getString("text", "") ?: ""
    if (text.isBlank()) {
      invoke.reject("Nothing to share")
      return
    }

    activity.runOnUiThread {
      val intent =
        Intent(Intent.ACTION_SEND).apply {
          type = "text/plain"
          putExtra(Intent.EXTRA_SUBJECT, title)
          putExtra(Intent.EXTRA_TEXT, text)
        }
      val chooser = Intent.createChooser(intent, title.ifBlank { "Share invoice" })
      chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        activity.startActivity(chooser)
        invoke.resolve()
      } catch (error: Exception) {
        invoke.reject("Sharing is unavailable: ${error.message}")
      }
    }
  }

  @Command
  fun shareFile(invoke: Invoke) {
    val args: JSObject = invoke.getArgs()
    val path = args.getString("path", "") ?: ""
    val mime = args.getString("mime", "application/pdf") ?: "application/pdf"
    val title = args.getString("title", "") ?: ""
    if (path.isBlank()) {
      invoke.reject("Missing file to share")
      return
    }

    activity.runOnUiThread {
      try {
        val file = File(path)
        val uri: Uri =
          FileProvider.getUriForFile(
            activity,
            "${activity.packageName}.share.fileprovider",
            file,
          )
        val intent =
          Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          }
        for (target in activity.packageManager.queryIntentActivities(intent, 0)) {
          activity.grantUriPermission(
            target.activityInfo.packageName,
            uri,
            Intent.FLAG_GRANT_READ_URI_PERMISSION,
          )
        }
        val chooser = Intent.createChooser(intent, title.ifBlank { "Share invoice" })
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        activity.startActivity(chooser)
        invoke.resolve()
      } catch (error: Exception) {
        invoke.reject("Sharing is unavailable: ${error.message}")
      }
    }
  }
}
