package {{PACKAGE}}.core

import io.github.alexgorbatchev.updater.State.Kind
import io.github.alexgorbatchev.updater.State.Reason
import java.util.Locale

data class UpdateNote(val item: Boolean, val text: String)

enum class UpdateAction { CHECK, INSTALL, CANCEL }

data class UpdateButton(val label: String, val action: UpdateAction)

/** What the interface shows about updates. Unlike the updater's own state, tests and previews can create it. */
data class UpdateView(
    val kind: Kind = Kind.IDLE,
    val version: String = "",
    val notes: List<UpdateNote> = emptyList(),
    val done: Long = 0,
    val size: Long = 0,
    val reason: Reason = Reason.NONE,
    val detail: String = "",
) {
    val message: String?
        get() = when (kind) {
            Kind.IDLE -> null
            Kind.AVAILABLE -> "Version $version is available (${amount(size)})."
            Kind.PERMISSION -> "Android needs your permission first. In the settings, allow this app to install apps."
            Kind.DOWNLOADING -> "Downloading version $version: ${amount(done)} of ${amount(size)}."
            Kind.INSTALLING -> "Installing version $version. The app will close. Open it again afterwards."
            Kind.CONFIRMING -> "Confirm the update when Android asks."
            Kind.FAILED -> failure()
            Kind.CHECKING -> "Checking for updates…"
            Kind.CURRENT -> "The app is up to date."
            Kind.UNREACHABLE -> detail.ifBlank { "Could not reach the update server." }
        }

    val button: UpdateButton?
        get() = when (kind) {
            Kind.IDLE, Kind.CURRENT -> UpdateButton("Check for updates", UpdateAction.CHECK)
            Kind.UNREACHABLE -> UpdateButton("Try again", UpdateAction.CHECK)
            Kind.AVAILABLE -> UpdateButton("Update", UpdateAction.INSTALL)
            Kind.PERMISSION -> UpdateButton("Open settings", UpdateAction.INSTALL)
            Kind.CONFIRMING -> UpdateButton("Show the request again", UpdateAction.INSTALL)
            Kind.FAILED -> UpdateButton("Try again", UpdateAction.INSTALL)
            Kind.DOWNLOADING -> UpdateButton("Cancel", UpdateAction.CANCEL)
            Kind.INSTALLING, Kind.CHECKING -> null
        }

    /** From 0 to 1 while downloading, and null otherwise. */
    val progress: Float?
        get() = if (kind == Kind.DOWNLOADING && size > 0) (done.toFloat() / size).coerceIn(0f, 1f) else null

    private fun failure(): String = detail.ifBlank {
        when (reason) {
            Reason.NETWORK -> "The download did not finish."
            Reason.STORAGE -> "The update could not be saved. Free some space."
            Reason.DAMAGED -> "The download was damaged."
            Reason.REJECTED -> "The download is not a newer version of this app."
            Reason.BLOCKED -> "This device does not allow the update."
            Reason.INCOMPATIBLE -> "This copy of the app cannot install the update."
            Reason.SYSTEM, Reason.NONE -> "Android refused the update."
        }
    }

    // A patch can be a few kilobytes.
    private fun amount(bytes: Long): String =
        if (bytes < 1_000_000) "${(bytes + 999) / 1000} KB" else String.format(Locale.ROOT, "%.1f MB", bytes / 1_000_000.0)
}
