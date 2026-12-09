package com.example.app // CI replaces this with the real app identifier

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.ContextCompat
import androidx.core.graphics.Insets
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import org.json.JSONObject
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val content = findViewById<View>(android.R.id.content)
        val systemEdges = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
            val safe = insets.getInsets(systemEdges)
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            WindowInsetsCompat.Builder(insets)
                .setInsets(systemEdges, Insets.NONE)
                .build()
        }
        ViewCompat.requestApplyInsets(content)
    }

    // window.print() does nothing in an Android WebView, so the page calls AndroidPrint.print(title) instead.
    // Google sign-in uses Android's own account picker (AndroidGoogle.signIn), so it never leaves the app.
    override fun onWebViewCreate(webView: WebView) {
        webView.addJavascriptInterface(PrintBridge(this, webView), "AndroidPrint")
        webView.addJavascriptInterface(GoogleBridge(this, webView), "AndroidGoogle")
    }
}

/** Opens Android's print dialog (print or save as PDF) for what the app is showing. */
class PrintBridge(private val activity: Activity, private val webView: WebView) {
    @JavascriptInterface
    fun print(title: String) {
        activity.runOnUiThread {
            val manager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
            manager.print(title, webView.createPrintDocumentAdapter(title), PrintAttributes.Builder().build())
        }
    }
}

/**
 * Shows Android's "Sign in with Google" account picker and answers window.__googleSignIn(token, error).
 * clientId is the web OAuth client Supabase trusts; Google also needs an Android client for this app's package
 * and signing certificate in the same Google Cloud project. nonce is the SHA-256 the page will check (see supabase.ts).
 */
class GoogleBridge(private val activity: Activity, private val webView: WebView) {
    @JavascriptInterface
    fun signIn(clientId: String, nonce: String) {
        val option = GetSignInWithGoogleOption.Builder(clientId).setNonce(nonce).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        activity.runOnUiThread {
            CredentialManager.create(activity).getCredentialAsync(
                activity,
                request,
                null,
                ContextCompat.getMainExecutor(activity),
                object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                    override fun onResult(result: GetCredentialResponse) {
                        val credential = result.credential
                        if (credential is CustomCredential &&
                            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                        ) {
                            reply(GoogleIdTokenCredential.createFrom(credential.data).idToken, null)
                        } else {
                            reply(null, "Google sign-in returned an unexpected answer.")
                        }
                    }

                    override fun onError(e: GetCredentialException) {
                        reply(
                            null,
                            if (e is GetCredentialCancellationException) "Google sign-in was cancelled."
                            else "Google sign-in failed: ${e.message ?: e.type}"
                        )
                    }
                },
            )
        }
    }

    private fun reply(token: String?, error: String?) {
        val arg = { v: String? -> if (v == null) "null" else JSONObject.quote(v) }
        val js = "window.__googleSignIn && window.__googleSignIn(${arg(token)}, ${arg(error)})"
        activity.runOnUiThread { webView.evaluateJavascript(js, null) }
    }
}
