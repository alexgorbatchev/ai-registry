package {{PACKAGE}}.update

import java.io.DataInputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Authenticated 24-byte header followed by 1 MiB AES-256-GCM records.
 * The header is passed as AAD to every record and binds magic, nonce prefix, versionCode, and total plaintext size.
 */
internal object EncryptedUpdateBundle {
    private val magic = "ANDAPK1\n".encodeToByteArray()
    private const val NONCE_PREFIX_BYTES = 8
    private const val HEADER_BYTES = 8 + NONCE_PREFIX_BYTES + 4 + 4
    private const val TAG_BYTES = 16
    private const val RECORD_BYTES = 1024 * 1024
    private const val MAX_APK_BYTES = 128 * 1024 * 1024

    fun decrypt(
        input: InputStream,
        output: OutputStream,
        key: ByteArray,
        expectedVersion: Int,
        checkActive: () -> Unit = {},
    ) {
        if (key.size != 32) throw IOException("Android update key must be 32 bytes")
        val stream = DataInputStream(input)
        val header = ByteArray(HEADER_BYTES).also(stream::readFully)
        val fields = ByteBuffer.wrap(header)
        val prefix = ByteArray(magic.size).also(fields::get)
        val nonce = ByteBuffer.allocate(12).put(ByteArray(NONCE_PREFIX_BYTES).also(fields::get))
        val declaredVersion = fields.int
        var remaining = fields.int
        if (!prefix.contentEquals(magic) || declaredVersion != expectedVersion || remaining !in 1..MAX_APK_BYTES) {
            throw IOException("Invalid Android update header")
        }
        val ciphertext = ByteArray(RECORD_BYTES + TAG_BYTES)
        val secret = SecretKeySpec(key, "AES")
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        var index = 0
        while (remaining > 0) {
            checkActive()
            val record = minOf(remaining, RECORD_BYTES)
            stream.readFully(ciphertext, 0, record + TAG_BYTES)
            cipher.init(
                Cipher.DECRYPT_MODE,
                secret,
                GCMParameterSpec(128, nonce.putInt(NONCE_PREFIX_BYTES, index++).array()),
            )
            cipher.updateAAD(header)
            val plaintext = try {
                cipher.doFinal(ciphertext, 0, record + TAG_BYTES)
            } catch (e: GeneralSecurityException) {
                throw IOException("Android update failed authentication", e)
            }
            output.write(plaintext)
            remaining -= record
        }
        if (stream.read() != -1) throw IOException("Unexpected trailing data after Android update")
    }
}
