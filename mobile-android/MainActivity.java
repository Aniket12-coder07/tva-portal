package com.trishavictoryacademy.portal;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

/**
 * OS-level screenshot & screen-recording blocker for Android phones/tablets.
 * FLAG_SECURE prevents:
 *  - Power + Volume Down screenshots
 *  - Android built-in screen recording
 *  - Third-party screen recording apps
 *  - Recent-apps switcher preview thumbnails
 * Applies across ALL videos, PDFs, notes, assignments, and practice tests!
 */
public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );
    }

    @Override
    public void onResume() {
        super.onResume();
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );
    }
}
