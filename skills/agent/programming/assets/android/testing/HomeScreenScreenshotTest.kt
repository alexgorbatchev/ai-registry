package {{PACKAGE}}.ui

import android.app.Application
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(application = Application::class, sdk = [35])
class HomeScreenScreenshotTest {
    @get:Rule
    val composeRule = createEmptyComposeRule()

    @Test
    fun homeW360() {
        composeRule.capturePage(ScreenshotDevice.W360, "home") { HomeScreen() }
    }

    @Test
    fun homeW412() {
        composeRule.capturePage(ScreenshotDevice.W412, "home") { HomeScreen() }
    }

    @Test
    fun homeW360Font130() {
        composeRule.capturePage(ScreenshotDevice.W360_FONT_130, "home") { HomeScreen() }
    }
}
