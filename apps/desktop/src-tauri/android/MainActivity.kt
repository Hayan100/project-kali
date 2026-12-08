package com.example.app // CI replaces this with the real app identifier

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.graphics.Insets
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
    override fun onWebViewCreate(webView: WebView) {
        webView.addJavascriptInterface(PrintBridge(this, webView), "AndroidPrint")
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
