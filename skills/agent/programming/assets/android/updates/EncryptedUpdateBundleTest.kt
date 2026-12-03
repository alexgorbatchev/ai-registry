package {{PACKAGE}}.update

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class EncryptedUpdateBundleTest {
    private val key = ByteArray(32) { (it * 7 + 3).toByte() }
    private val wrongKey = ByteArray(32) { (it * 7 + 4).toByte() }

    private fun encrypt(plaintext: ByteArray, version: Int, keyBytes: ByteArray = key): ByteArray {
        val prefix = ByteArray(8) { (it + 1).toByte() }
        val header = ByteBuffer.allocate(24)
            .put("ANDAPK1\n".encodeToByteArray())
            .put(prefix)
            .putInt(version)
            .putInt(plaintext.size)
            .array()
        val nonce = ByteBuffer.allocate(12).put(prefix)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val secret = SecretKeySpec(keyBytes, "AES")
        val out = ByteArrayOutputStream()
        out.write(header)
        val chunkSize = 1024 * 1024
        var offset = 0
        var index = 0
        while (offset < plaintext.size) {
            val length = minOf(chunkSize, plaintext.size - offset)
            cipher.init(Cipher.ENCRYPT_MODE, secret, GCMParameterSpec(128, nonce.putInt(8, index++).array()))
            cipher.updateAAD(header)
            out.write(cipher.doFinal(plaintext, offset, length))
            offset += length
        }
        return out.toByteArray()
    }

    @Test
    fun decryptRoundTripsSingleAndMultiChunkPayloads() {
        val small = "PK\u0003\u0004demo-apk".encodeToByteArray()
        val smallOut = ByteArrayOutputStream()
        EncryptedUpdateBundle.decrypt(ByteArrayInputStream(encrypt(small, 5)), smallOut, key, 5)
        assertArrayEquals(small, smallOut.toByteArray())

        val large = ByteArray(1024 * 1024 + 4096) { (it * 13 + 5).toByte() }
        val largeOut = ByteArrayOutputStream()
        EncryptedUpdateBundle.decrypt(ByteArrayInputStream(encrypt(large, 12)), largeOut, key, 12)
        assertArrayEquals(large, largeOut.toByteArray())
    }

    @Test
    fun decryptRejectsTamperingWrongKeyVersionAndTrailingBytes() {
        val payload = ByteArray(1024) { 0x42 }
        val bundle = encrypt(payload, 8)

        fun expectFail(data: ByteArray, k: ByteArray = key, version: Int = 8) {
            try {
                EncryptedUpdateBundle.decrypt(ByteArrayInputStream(data), ByteArrayOutputStream(), k, version)
                fail("Expected IOException")
            } catch (_: IOException) {
                // expected
            }
        }

        expectFail(bundle, wrongKey, 8)
        expectFail(bundle, key, 9)
        expectFail(bundle, ByteArray(16), 8)
        expectFail(bundle.copyOf().also { it[0] = 'X'.code.toByte() })
        expectFail(bundle.copyOf().also { it[10] = (it[10].toInt() xor 1).toByte() })
        expectFail(bundle.copyOf().also { it[30] = (it[30].toInt() xor 1).toByte() })
        expectFail(bundle + byteArrayOf(0))
    }

    @Test
    fun apkIdentityRequiresMatchingPackageSignerAndHigherVersion() {
        val installed = ApkIdentity("{{PACKAGE}}", 5, setOf("certA"))
        assertTrue(ApkIdentity("{{PACKAGE}}", 6, setOf("certA")).canReplace(installed, 6))
        assertFalse(ApkIdentity("{{PACKAGE}}", 5, setOf("certA")).canReplace(installed, 5))
        assertFalse(ApkIdentity("{{PACKAGE}}", 6, setOf("certA")).canReplace(installed, 7))
        assertFalse(ApkIdentity("{{PACKAGE}}", 6, setOf("certB")).canReplace(installed, 6))
        assertFalse(ApkIdentity("{{PACKAGE}}", 6, emptySet()).canReplace(installed, 6))
        assertFalse(ApkIdentity("com.other.app", 6, setOf("certA")).canReplace(installed, 6))
    }

    @Test
    fun githubSourceFindsNewestReleaseHandlesRateLimitAndPreparesApk() = runTest {
        val server = MockWebServer()
        server.start()
        try {
            val baseUrl = server.url("").toString().trimEnd('/')
            val repo = "owner/releases"
            val asset = "{{ASSET_NAME}}"
            val apkBytes = "PK\u0003\u0004updated-apk".encodeToByteArray()
            val encrypted = encrypt(apkBytes, 9)

            val releasesJson = """
                [
                  {"tag_name":"android-v10","draft":true,"prerelease":false,"assets":[{"name":"$asset","browser_download_url":"$baseUrl/$repo/releases/download/android-v10/$asset"}]},
                  {"tag_name":"android-v8","draft":false,"prerelease":false,"assets":[{"name":"$asset","browser_download_url":"$baseUrl/$repo/releases/download/android-v8/$asset"}]},
                  {"tag_name":"android-v9","draft":false,"prerelease":false,"assets":[{"name":"$asset","browser_download_url":"$baseUrl/$repo/releases/download/android-v9/$asset"}]}
                ]
            """.trimIndent()
            server.enqueue(MockResponse(code = 200, body = releasesJson))
            server.enqueue(MockResponse.Builder().code(200).body(okio.Buffer().write(encrypted)).build())
            server.enqueue(MockResponse(code = 429, headers = okhttp3.Headers.headersOf("Retry-After", "120")))

            val clock = Clock.fixed(Instant.parse("2026-12-03T12:00:00Z"), ZoneOffset.UTC)
            val source = GitHubAppUpdateSource(
                http = OkHttpClient(),
                repository = repo,
                assetName = asset,
                apiBaseUrl = baseUrl,
                downloadBaseUrl = baseUrl,
                clock = clock,
            )

            val update = source.latest(installedVersion = 5)
            assertEquals(AppUpdate(9, "$baseUrl/$repo/releases/download/android-v9/$asset"), update)

            val outFile = File.createTempFile("update-test-", ".apk")
            try {
                source.prepare(update!!, key, outFile)
                assertArrayEquals(apkBytes, outFile.readBytes())
            } finally {
                outFile.delete()
            }

            try {
                source.latest(installedVersion = 5)
                fail("Expected UpdateRateLimitedException")
            } catch (e: UpdateRateLimitedException) {
                assertEquals(Instant.parse("2026-12-03T12:02:00Z"), e.retryAt)
            }

            assertNull(
                GitHubAppUpdateSource.newestUpdate(
                    listOf(GitHubReleaseRecord("android-v5", false, false, listOf(GitHubReleaseAsset(asset, "$baseUrl/$repo/releases/download/android-v5/$asset")))),
                    repo,
                    asset,
                    installedVersion = 5,
                    downloadBaseUrl = baseUrl,
                ),
            )
        } finally {
            server.close()
        }
    }
}
