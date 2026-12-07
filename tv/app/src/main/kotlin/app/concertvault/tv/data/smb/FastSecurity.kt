package app.concertvault.tv.data.smb

import com.hierynomus.security.AEADBlockCipher
import com.hierynomus.security.Cipher
import com.hierynomus.security.DerivationFunction
import com.hierynomus.security.Mac
import com.hierynomus.security.MessageDigest
import com.hierynomus.security.SecurityException
import com.hierynomus.security.SecurityProvider
import com.hierynomus.security.bc.BCSecurityProvider
import com.hierynomus.security.jce.JceSecurityProvider

/**
 * smbj's crypto (message signing, encryption) through Android's own provider first: it runs natively
 * with the chip's AES instructions. smbj's default, Bouncy Castle in plain Java, verified the Mac's
 * signed answers at ~4 MB/s on a Chromecast, too slow for Blu-ray remuxes (the network did 30 MB/s).
 * Anything Android doesn't offer still comes from Bouncy Castle.
 */
class FastSecurity : SecurityProvider {
    private val native = JceSecurityProvider()
    private val fallback = BCSecurityProvider()

    private inline fun <T> either(native: () -> T, fallback: () -> T): T = try {
        native()
    } catch (_: SecurityException) {
        fallback()
    } catch (_: RuntimeException) {
        fallback()
    }

    override fun getDigest(name: String): MessageDigest = either({ native.getDigest(name) }, { fallback.getDigest(name) })
    override fun getMac(name: String): Mac = either({ native.getMac(name) }, { fallback.getMac(name) })
    override fun getCipher(name: String): Cipher = either({ native.getCipher(name) }, { fallback.getCipher(name) })
    override fun getAEADBlockCipher(name: String): AEADBlockCipher = either({ native.getAEADBlockCipher(name) }, { fallback.getAEADBlockCipher(name) })
    override fun getDerivationFunction(name: String): DerivationFunction = either({ native.getDerivationFunction(name) }, { fallback.getDerivationFunction(name) })
}
