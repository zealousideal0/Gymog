package com.gymog.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.util.Log;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import gymog.Gymog;

public class MainActivity extends Activity {
    private static final int REQUEST_WRITE_STORAGE = 1;
    private String pendingExportUrl;
    private String pendingExportMimeType;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        new Thread(() -> Gymog.startServer(getFilesDir().getAbsolutePath())).start();

        WebView webView = new WebView(this);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.setWebViewClient(new WebViewClient());
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) ->
                handleDownload(url, mimeType));

        setContentView(webView);

        webView.postDelayed(
                () -> webView.loadUrl("http://127.0.0.1:8080"),
                500
        );
    }

    private void handleDownload(String url, String mimeType) {
        Uri uri = Uri.parse(url);
        if (!"http".equals(uri.getScheme())
                || !"127.0.0.1".equals(uri.getHost())
                || uri.getPort() != 8080
                || !"/export-data".equals(uri.getPath())) {
            Toast.makeText(this, "Unsupported download.", Toast.LENGTH_SHORT).show();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && Build.VERSION.SDK_INT <= Build.VERSION_CODES.P
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            pendingExportUrl = url;
            pendingExportMimeType = mimeType;
            requestPermissions(
                    new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                    REQUEST_WRITE_STORAGE
            );
            return;
        }

        enqueueExport(uri, mimeType);
    }

    private void enqueueExport(Uri uri, String mimeType) {
        DownloadManager downloadManager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
        if (downloadManager == null) {
            Toast.makeText(this, "Download service is unavailable.", Toast.LENGTH_LONG).show();
            return;
        }

        DownloadManager.Request request = new DownloadManager.Request(uri)
                .setTitle("gymog.json")
                .setDescription("Exporting Gymog data")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "gymog.json");
        if (mimeType != null && !mimeType.isEmpty()) {
            request.setMimeType(mimeType);
        }

        try {
            downloadManager.enqueue(request);
            Toast.makeText(this, "Export started. gymog.json will appear in Downloads.", Toast.LENGTH_LONG).show();
        } catch (IllegalArgumentException | SecurityException error) {
            Log.e("Gymog", "Failed to start export download", error);
            Toast.makeText(this, "Could not start the export download.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQUEST_WRITE_STORAGE) {
            return;
        }

        String url = pendingExportUrl;
        String mimeType = pendingExportMimeType;
        pendingExportUrl = null;
        pendingExportMimeType = null;

        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED && url != null) {
            enqueueExport(Uri.parse(url), mimeType);
        } else {
            Toast.makeText(this, "Storage permission is required to export workouts.", Toast.LENGTH_LONG).show();
        }
    }
}
