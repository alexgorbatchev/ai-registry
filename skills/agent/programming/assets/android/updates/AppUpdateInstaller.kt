package {{PACKAGE}}.android

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.util.AtomicFile
import androidx.core.content.FileProvider
import {{PACKAGE}}.BuildConfig
import {{PACKAGE}}.update.ApkIdentity
import {{PACKAGE}}.update.AppUpdate
import {{PACKAGE}}.update.GitHubAppUpdateSource
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient

class AppUpdateFileProvider : FileProvider()

/** Android storage and installer adapter for encrypted self-hosted APK updates. */
internal class AppUpdateInstaller(
    private val context: Context,
    http: OkHttpClient,
    repository: String = BuildConfig.UPDATE_RELEASE_REPOSITORY,
    assetName: String = BuildConfig.UPDATE_ASSET_NAME,
) {
    private val source = GitHubAppUpdateSource(http, repository = repository, assetName = assetName)
    private val keyFile = AtomicFile(File(context.noBackupFilesDir, "app-update.key"))
    private val packageFile = File(context.cacheDir, "android-update/update.apk")

    suspend fun provisioned(): Boolean = withContext(Dispatchers.IO) { readKey() != null }

    suspend fun check(): AppUpdate? = source.latest(BuildConfig.VERSION_CODE)

    suspend fun prepareInstallIntent(update: AppUpdate): Intent = withContext(Dispatchers.IO) {
        val key = readKey() ?: throw IOException("Android update key is missing")
        val parent = packageFile.parentFile ?: throw IOException("Invalid update cache path")
        if (!parent.isDirectory && !parent.mkdirs()) {
            throw IOException("Could not create Android update cache directory")
        }
        try {
            source.prepare(update, key, packageFile)
            verifyArchive(update)
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", packageFile)
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, APK_MIME_TYPE)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        } catch (e: Exception) {
            clearPackage()
            throw e
        }
    }

    fun clearPackage() {
        packageFile.delete()
    }

    private fun readKey(): ByteArray? {
        val existing = try {
            keyFile.readFully()
        } catch (_: FileNotFoundException) {
            null
        }
        if (existing != null) {
            if (existing.size != KEY_BYTES) throw IOException("Invalid stored Android update key")
            return existing
        }
        val bootstrapHex = BuildConfig.UPDATE_BOOTSTRAP_KEY
        if (bootstrapHex.isEmpty()) return null
        val key = bootstrapHex.hexToByteArray()
        if (key.size != KEY_BYTES) throw IOException("Bootstrap Android update key must be 32 bytes")
        val output = keyFile.startWrite()
        try {
            output.write(key)
            keyFile.finishWrite(output)
        } catch (e: IOException) {
            keyFile.failWrite(output)
            throw e
        }
        if (!keyFile.readFully().contentEquals(key)) throw IOException("Could not persist Android update key")
        return key
    }

    @Suppress("DEPRECATION") // The int-flags PackageManager APIs also support API 29-32.
    private fun verifyArchive(update: AppUpdate) {
        val manager = context.packageManager
        val archive = manager.getPackageArchiveInfo(packageFile.path, PackageManager.GET_SIGNING_CERTIFICATES)
            ?: throw IOException("Invalid Android update APK")
        val installed = manager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        if (!archive.identity().canReplace(installed.identity(), update.versionCode)) {
            throw IOException("Android update APK has the wrong package, version, or signing certificate")
        }
    }

    private fun PackageInfo.identity() = ApkIdentity(
        packageName = packageName,
        versionCode = longVersionCode,
        signers = signingInfo?.apkContentsSigners.orEmpty().map { it.toCharsString() }.toSet(),
    )

    private companion object {
        const val KEY_BYTES = 32
        const val APK_MIME_TYPE = "application/vnd.android.package-archive"
    }
}
