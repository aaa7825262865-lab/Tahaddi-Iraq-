# AdMob linked without initialization diagnostic

This branch restores the native AdMob dependency and Expo config plugin but intentionally does not import, initialize, or render any AdMob SDK components. This build isolates native plugin/dependency integration from runtime SDK initialization.
