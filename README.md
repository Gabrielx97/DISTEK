# DISTEK Android (MVP)

Esta branch é independente do Lovable/web. Usa o mesmo endpoint Supabase e as mesmas salas. Não contém credenciais privadas. Requer build nativo; Expo Go não suporta LiveKit.

Instale Node, Java/Android SDK. Execute `npm install`, `npx expo prebuild --platform android`, depois `cd android` e `./gradlew assembleRelease` (Windows: `gradlew.bat assembleRelease`). O APK fica em `app/build/outputs/apk/release/`. O build de teste deve ser assinado; o template Expo normalmente usa a chave debug para release local. Valide em aparelho real. Não foi compilado nem testado ainda. A transmissão é de vídeo da tela e microfone; captura do áudio interno de jogos não foi implementada. A resolução e FPS reais dependem do aparelho/rede. iOS precisa de Broadcast Extension e build próprio.
