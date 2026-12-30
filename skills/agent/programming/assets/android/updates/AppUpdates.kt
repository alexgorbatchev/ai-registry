package {{PACKAGE}}.android

import android.app.Activity
import {{PACKAGE}}.core.UpdateAction
import {{PACKAGE}}.core.UpdateNote
import {{PACKAGE}}.core.UpdateView
import io.github.alexgorbatchev.updater.State
import io.github.alexgorbatchev.updater.Updater
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Holds the updater, of which a process may have only one, while activities come and go. */
object AppUpdates {
    private val current = MutableStateFlow(UpdateView())
    val view: StateFlow<UpdateView> = current.asStateFlow()

    private var updater: Updater? = null

    /** Checks nothing by itself. To check on a schedule as well, call checkEvery on the new updater. */
    fun start(activity: Activity) {
        if (updater == null) updater = Updater(activity) { current.value = it.toView() }
    }

    fun perform(action: UpdateAction) {
        when (action) {
            UpdateAction.CHECK -> updater?.check()
            UpdateAction.INSTALL -> updater?.install()
            UpdateAction.CANCEL -> updater?.cancel()
        }
    }

    private fun State.toView(): UpdateView = UpdateView(
        kind = kind,
        version = release?.versionName.orEmpty(),
        notes = release?.notes.orEmpty().map { UpdateNote(it.item, it.text) },
        done = done,
        size = release?.size ?: 0,
        reason = reason,
        detail = detail,
    )
}
