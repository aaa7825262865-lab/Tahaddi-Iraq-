# AdMob manual app ID diagnostic

This branch keeps react-native-google-mobile-ads 17.6.1 linked, omits the package Expo config plugin, and adds only the required Android APPLICATION_ID manifest metadata through a minimal local config plugin. The metadata uses tools:replace to resolve the library manifest placeholder conflict. No AdMob JavaScript initialization or ad views are present. Test only; do not publish.
