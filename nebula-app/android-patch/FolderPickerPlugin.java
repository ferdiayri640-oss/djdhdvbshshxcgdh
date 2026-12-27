package gg.obliviondbf.nebula;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** Native folder picker: lets the user pick a folder and returns all files incl. subfolders as base64. */
@CapacitorPlugin(name = "FolderPicker")
public class FolderPickerPlugin extends Plugin {

    private static final int MAX_FILES = 800;
    private static final long MAX_FILE_BYTES = 20L * 1024 * 1024;
    private static final long MAX_TOTAL_BYTES = 60L * 1024 * 1024;

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        try {
            startActivityForResult(call, intent, "folderResult");
        } catch (Exception e) {
            call.reject("Ordnerauswahl konnte nicht geöffnet werden: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void folderResult(final PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Abgebrochen");
            return;
        }
        final Uri treeUri = result.getData().getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(treeUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) {}
        final ContentResolver resolver = getContext().getContentResolver();
        final Activity activity = getActivity();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    final JSObject out = readTree(resolver, treeUri);
                    activity.runOnUiThread(new Runnable() {
                        @Override
                        public void run() { call.resolve(out); }
                    });
                } catch (final Exception e) {
                    activity.runOnUiThread(new Runnable() {
                        @Override
                        public void run() { call.reject("Ordner konnte nicht gelesen werden: " + e.getMessage()); }
                    });
                }
            }
        }).start();
    }

    private JSObject readTree(ContentResolver resolver, Uri treeUri) {
        String rootId = DocumentsContract.getTreeDocumentId(treeUri);
        String rootName = "ordner";
        Cursor c = null;
        try {
            c = resolver.query(DocumentsContract.buildDocumentUriUsingTree(treeUri, rootId),
                new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null);
            if (c != null && c.moveToFirst()) {
                String n = c.getString(0);
                if (n != null && n.length() > 0) rootName = n;
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        JSArray files = new JSArray();
        JSArray skipped = new JSArray();
        long[] totals = new long[] { 0L, 0L }; // total bytes, file count
        walk(resolver, treeUri, rootId, "", files, skipped, totals);
        JSObject out = new JSObject();
        out.put("name", rootName);
        out.put("files", files);
        out.put("skipped", skipped);
        return out;
    }

    private void walk(ContentResolver resolver, Uri treeUri, String parentId, String prefix, JSArray files, JSArray skipped, long[] totals) {
        Cursor c = null;
        try {
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId);
            c = resolver.query(childrenUri, new String[] {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE
            }, null, null, null);
            while (c != null && c.moveToNext()) {
                if (totals[1] >= MAX_FILES) {
                    skipped.put(prefix.length() == 0 ? "(zu viele Dateien)" : prefix + "/…");
                    return;
                }
                String id = c.getString(0);
                String name = c.getString(1);
                String mime = c.getString(2);
                if (name == null || name.length() == 0) name = "datei";
                if (id == null) continue;
                String rel = prefix.length() == 0 ? name : prefix + "/" + name;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    walk(resolver, treeUri, id, rel, files, skipped, totals);
                } else {
                    Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, id);
                    byte[] data = readFile(resolver, docUri, skipped, rel, totals);
                    if (data != null) {
                        JSObject item = new JSObject();
                        item.put("path", rel);
                        item.put("data", Base64.encodeToString(data, Base64.NO_WRAP));
                        files.put(item);
                        totals[0] += data.length;
                        totals[1] += 1;
                    }
                }
            }
        } catch (Exception e) {
            skipped.put(prefix.length() == 0 ? "(Ordner nicht lesbar)" : prefix);
        } finally {
            if (c != null) c.close();
        }
    }

    private byte[] readFile(ContentResolver resolver, Uri docUri, JSArray skipped, String rel, long[] totals) {
        InputStream in = null;
        try {
            in = resolver.openInputStream(docUri);
            if (in == null) { skipped.put(rel); return null; }
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            long count = 0;
            int r;
            while ((r = in.read(buf)) != -1) {
                count += r;
                if (count > MAX_FILE_BYTES) { skipped.put(rel); return null; }
                bos.write(buf, 0, r);
            }
            if (totals[0] + count > MAX_TOTAL_BYTES) { skipped.put(rel); return null; }
            return bos.toByteArray();
        } catch (Exception e) {
            skipped.put(rel);
            return null;
        } finally {
            if (in != null) { try { in.close(); } catch (Exception ignored) {} }
        }
    }
}
