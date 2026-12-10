package com.seanbaace.footballstats;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// Descarga la versión nueva y abre el instalador de Android, sin pasar por el
// navegador. El archivo se guarda: si ya está bajado no se vuelve a descargar.
@CapacitorPlugin(name = "Actualizador")
public class ActualizadorPlugin extends Plugin {

    // Fija aquí a propósito: la página no puede pedir que se instale otra cosa.
    private static final String APK_URL = "https://seanbaace-ship-it.github.io/football-stats-pro/app-debug.apk";

    @PluginMethod
    public void instalar(PluginCall call) {
        Integer version = call.getInt("version");
        if (version == null) {
            call.reject("Falta la versión");
            return;
        }
        new Thread(() -> {
            try {
                File apk = new File(getContext().getCacheDir(), "actualizacion-" + version + ".apk");
                if (!esValido(apk)) descargar(version, apk);

                // Sin este permiso Android no deja instalar desde la app.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        && !getContext().getPackageManager().canRequestPackageInstalls()) {
                    Intent ajustes = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getContext().getPackageName()));
                    ajustes.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(ajustes);
                    responder(call, "permiso");
                    return;
                }

                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent instalador = new Intent(Intent.ACTION_VIEW);
                instalador.setDataAndType(uri, "application/vnd.android.package-archive");
                instalador.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(instalador);
                responder(call, "instalador");
            } catch (Exception e) {
                call.reject("No se pudo actualizar: " + e.getMessage(), e);
            }
        }).start();
    }

    private void responder(PluginCall call, String estado) {
        JSObject r = new JSObject();
        r.put("estado", estado);
        call.resolve(r);
    }

    private boolean esValido(File apk) {
        if (!apk.exists()) return false;
        PackageInfo info = getContext().getPackageManager().getPackageArchiveInfo(apk.getPath(), 0);
        return info != null && getContext().getPackageName().equals(info.packageName);
    }

    private void descargar(int version, File destino) throws IOException {
        // Las descargas de versiones anteriores ya no sirven.
        File[] viejos = getContext().getCacheDir().listFiles((dir, nombre) -> nombre.startsWith("actualizacion-"));
        if (viejos != null) for (File f : viejos) f.delete();

        File parcial = new File(destino.getPath() + ".parcial");
        HttpURLConnection con = (HttpURLConnection) new URL(APK_URL + "?v=" + version).openConnection();
        con.setConnectTimeout(20000);
        con.setReadTimeout(30000);
        try {
            if (con.getResponseCode() != 200) throw new IOException("respuesta " + con.getResponseCode());
            long total = con.getContentLength();
            try (InputStream entrada = con.getInputStream(); OutputStream salida = new FileOutputStream(parcial)) {
                byte[] bloque = new byte[65536];
                long bajado = 0;
                int anterior = -1;
                int n;
                while ((n = entrada.read(bloque)) != -1) {
                    salida.write(bloque, 0, n);
                    bajado += n;
                    int porcentaje = total > 0 ? (int) (bajado * 100 / total) : -1;
                    if (porcentaje != anterior) {
                        anterior = porcentaje;
                        JSObject p = new JSObject();
                        p.put("porcentaje", porcentaje);
                        notifyListeners("progreso", p);
                    }
                }
            }
        } finally {
            con.disconnect();
        }
        if (!parcial.renameTo(destino) || !esValido(destino)) throw new IOException("la descarga quedó incompleta");
    }
}
