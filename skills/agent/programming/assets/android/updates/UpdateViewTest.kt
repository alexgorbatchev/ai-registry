package {{PACKAGE}}.core

import io.github.alexgorbatchev.updater.State.Kind
import io.github.alexgorbatchev.updater.State.Reason
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class UpdateViewTest {
    @Test
    fun offersACheckUntilThereIsAnUpdate() {
        assertNull(UpdateView().message)
        for (kind in listOf(Kind.IDLE, Kind.CURRENT, Kind.UNREACHABLE)) {
            assertEquals(UpdateAction.CHECK, UpdateView(kind).button?.action)
        }
    }

    @Test
    fun namesTheVersionAndTheSizeOfAnUpdate() {
        val view = UpdateView(Kind.AVAILABLE, version = "1.2.0", size = 2_340_000)
        assertEquals("Version 1.2.0 is available (2.3 MB).", view.message)
        assertEquals(UpdateAction.INSTALL, view.button?.action)
        assertNull(view.progress)
        assertEquals("Version 1.2.0 is available (16 KB).", view.copy(size = 15_412).message)
    }

    @Test
    fun showsProgressAndCancelsWhileDownloading() {
        val view = UpdateView(Kind.DOWNLOADING, version = "1.2.0", done = 1_000_000, size = 4_000_000)
        assertEquals("Downloading version 1.2.0: 1.0 MB of 4.0 MB.", view.message)
        assertEquals(0.25f, view.progress!!, 0f)
        assertEquals(UpdateAction.CANCEL, view.button?.action)
        assertNull(view.copy(size = 0).progress)
    }

    @Test
    fun leavesNothingToPressWhileBusy() {
        for (kind in listOf(Kind.CHECKING, Kind.INSTALLING)) {
            assertNotNull(UpdateView(kind).message)
            assertNull(UpdateView(kind).button)
        }
    }

    @Test
    fun continuesTheInstallationAfterEveryStop() {
        for (kind in listOf(Kind.PERMISSION, Kind.CONFIRMING, Kind.FAILED)) {
            assertNotNull(UpdateView(kind).message)
            assertEquals(UpdateAction.INSTALL, UpdateView(kind).button?.action)
        }
    }

    @Test
    fun explainsEveryFailure() {
        val messages = (Reason.entries - Reason.NONE).map { UpdateView(Kind.FAILED, reason = it).message }
        assertEquals(messages.size, messages.toSet().size)
    }

    @Test
    fun prefersExactFailureDetailOverGenericFallback() {
        assertEquals(
            "No release manifest found (HTTP 404)",
            UpdateView(Kind.UNREACHABLE, detail = "No release manifest found (HTTP 404)").message,
        )
        assertEquals(
            "Could not reach the update server.",
            UpdateView(Kind.UNREACHABLE).message,
        )
        assertEquals(
            "Wrong key for the update",
            UpdateView(Kind.FAILED, reason = Reason.INCOMPATIBLE, detail = "Wrong key for the update").message,
        )
    }
}
