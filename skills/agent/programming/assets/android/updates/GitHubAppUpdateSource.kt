package {{PACKAGE}}.update

import java.io.File
import java.io.IOException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.coroutines.executeAsync

internal data class AppUpdate(val versionCode: Int, val url: String)

internal class UpdateRateLimitedException(val retryAt: Instant) :
    IOException("GitHub API rate limit reached; retry after $retryAt")

internal data class ApkIdentity(val packageName: String, val versionCode: Long, val signers: Set<String>) {
    fun canReplace(installed: ApkIdentity, expectedVersion: Int): Boolean =
        packageName == installed.packageName &&
            versionCode == expectedVersion.toLong() &&
            versionCode > installed.versionCode &&
            signers.isNotEmpty() &&
            signers == installed.signers
}

@Serializable
internal data class GitHubReleaseAsset(
    val name: String = "",
    @SerialName("browser_download_url") val downloadUrl: String = "",
)

@Serializable
internal data class GitHubReleaseRecord(
    @SerialName("tag_name") val tagName: String? = null,
    val draft: Boolean = false,
    val prerelease: Boolean = false,
    val assets: List<GitHubReleaseAsset> = emptyList(),
)

internal class GitHubAppUpdateSource(
    http: OkHttpClient,
    private val repository: String,
    private val assetName: String = "{{ASSET_NAME}}",
    private val apiBaseUrl: String = "https://api.github.com",
    private val downloadBaseUrl: String = "https://github.com",
    private val clock: Clock = Clock.systemUTC(),
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val client = http.newBuilder().callTimeout(Duration.ofMinutes(5)).build()
    private var retryAt: Instant? = null

    suspend fun latest(installedVersion: Int): AppUpdate? = withContext(Dispatchers.IO) {
        retryAt?.takeIf { it.isAfter(clock.instant()) }?.let { throw UpdateRateLimitedException(it) }
        val request = Request.Builder()
            .url("${apiBaseUrl.trimEnd('/')}/repos/$repository/releases?per_page=30")
            .header("Accept", "application/vnd.github+json")
            .build()
        client.newCall(request).executeAsync().use { response ->
            checkRateLimit(response)
            if (!response.isSuccessful) throw IOException("GitHub releases check failed: HTTP ${response.code}")
            val releases = json.decodeFromString<List<GitHubReleaseRecord>>(response.body.string())
            newestUpdate(releases, repository, assetName, installedVersion, downloadBaseUrl)
        }
    }

    suspend fun prepare(update: AppUpdate, key: ByteArray, output: File) = withContext(Dispatchers.IO) {
        client.newCall(Request.Builder().url(update.url).build()).executeAsync().use { response ->
            if (!response.isSuccessful) throw IOException("Android update download failed: HTTP ${response.code}")
            response.body.byteStream().buffered().use { input ->
                output.outputStream().buffered().use { plaintext ->
                    EncryptedUpdateBundle.decrypt(input, plaintext, key, update.versionCode) { ensureActive() }
                }
            }
        }
    }

    private fun checkRateLimit(response: Response) {
        if (response.code != 403 && response.code != 429) return
        val remaining = response.header("X-RateLimit-Remaining")
        val retryAfter = response.header("Retry-After")?.toLongOrNull()
        val resetEpoch = response.header("X-RateLimit-Reset")?.toLongOrNull()
        if (response.code == 429 || remaining == "0" || retryAfter != null) {
            val next = when {
                retryAfter != null && retryAfter > 0 -> clock.instant().plusSeconds(retryAfter)
                resetEpoch != null -> Instant.ofEpochSecond(resetEpoch)
                else -> clock.instant().plusSeconds(60)
            }
            retryAt = next
            throw UpdateRateLimitedException(next)
        }
    }

    companion object {
        private val TAG = Regex("android-v([1-9][0-9]{0,9})")
        private const val MAX_VERSION = 2_100_000_000

        internal fun newestUpdate(
            releases: List<GitHubReleaseRecord>,
            repository: String,
            assetName: String,
            installedVersion: Int,
            downloadBaseUrl: String = "https://github.com",
        ): AppUpdate? {
            val base = downloadBaseUrl.trimEnd('/')
            return releases.asSequence()
                .filter { !it.draft && !it.prerelease }
                .mapNotNull { release ->
                    val tag = release.tagName ?: return@mapNotNull null
                    val version = TAG.matchEntire(tag)?.groupValues?.get(1)?.toIntOrNull() ?: return@mapNotNull null
                    val expectedUrl = "$base/$repository/releases/download/$tag/$assetName"
                    if (
                        version <= installedVersion ||
                        version > MAX_VERSION ||
                        release.assets.none { it.name == assetName && it.downloadUrl == expectedUrl }
                    ) {
                        null
                    } else {
                        AppUpdate(version, expectedUrl)
                    }
                }
                .maxByOrNull { it.versionCode }
        }
    }
}
