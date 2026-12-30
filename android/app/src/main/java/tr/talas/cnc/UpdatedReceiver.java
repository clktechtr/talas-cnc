package tr.talas.cnc;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;

/** Güncelleme kurulunca uygulamayı yeniden açar. */
public class UpdatedReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent in) {
        if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(in.getAction())) return;
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        // Android 10+ arka plandan ekran açmaya yalnız "üzerinde göster" izniyle izin verir
        if (Build.VERSION.SDK_INT < 29 || Settings.canDrawOverlays(c)) {
            try { c.startActivity(open); } catch (Exception ignored) { }
        }
        // açılamazsa diye: dokununca açan bildirim (uygulama açılınca kendisi silinir)
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel("talas_upd", "Güncelleme", NotificationManager.IMPORTANCE_HIGH));
            PendingIntent pi = PendingIntent.getActivity(c, 7, open, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, "talas_upd") : new Notification.Builder(c);
            nm.notify(7, b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("Talaş güncellendi")
                    .setContentText("Açmak için dokun").setContentIntent(pi).setAutoCancel(true).build());
        } catch (Exception ignored) { }
    }
}
