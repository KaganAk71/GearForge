<div align="center">

# GearForge — Parametric 3D Gear Engine

<p>
  <a href="#english">🇬🇧 English</a> •
  <a href="#türkçe">🇹🇷 Türkçe</a> •
  <a href="#tech-stack">🛠️ Tech Stack / Teknoloji Stack</a> •
  <a href="#star-history">📈 Star History</a>
</p>

<p>
  <img src="https://img.shields.io/github/stars/KaganAk71/GearForge?style=for-the-badge&color=ff0080" alt="GitHub Stars" />
  <img src="https://img.shields.io/github/forks/KaganAk71/GearForge?style=for-the-badge&color=00eaff" alt="GitHub Forks" />
  <img src="https://img.shields.io/github/issues/KaganAk71/GearForge?style=for-the-badge&color=ffe600" alt="GitHub Issues" />
  <img src="https://img.shields.io/github/license/KaganAk71/GearForge?style=for-the-badge&color=7CFF00" alt="License" />
</p>

<p>
  <em>A professional, zero-install, local-first parametric 3D gear designer and print-load analyzer.</em><br/>
  <em>Profesyonel, kurulum gerektirmeyen, tamamen yerel çalışan parametrik 3B dişli tasarımcısı ve baskı yükü analizörü.</em>
</p>

</div>

---

<h2 id="tech-stack">🛠️ Tech Stack / Teknoloji Stack</h2>

<div align="center">

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript_ES2022-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white)
![WebAssembly](https://img.shields.io/badge/WebAssembly-654FF0?style=for-the-badge&logo=webassembly&logoColor=white)
![C](https://img.shields.io/badge/C_Engine-A8B9CC?style=for-the-badge&logo=c&logoColor=black)

</div>

| Katman / Layer | Teknoloji / Technology | Açıklama / Description |
| :--- | :--- | :--- |
| **Engineering Core** | **C → WebAssembly (`wasm/gear_engine.wasm`)** | Dişli kinematiği, hacim entegrasyonu ve baskı yükü hesaplamaları (`wasm/gear_engine.c`, `js/wasmBridge.js`) |
| **3D Engine** | **Three.js (`vendor/three/`)** | Gerçek zamanlı 3B sahne, `OrbitControls`, `STLExporter`, `3MFLoader` ve prosedürel geometri (`js/gearGeometry.js`) |
| **Application Logic** | **Vanilla JavaScript (ES2022 Modules)** | Sıfır harici bağımlılık, modüler mimari (`js/main.js`, `js/threemfAnalyzer.js`, `js/i18n.js`) |
| **UI & Styling** | **HTML5 & CSS3 (Material Design 3)** | Koyu/açık tema desteği, duyarlı arayüz ve çift dil (TR/EN) yapısı (`index.html`, `styles.css`) |
| **Runtime** | **Zero-Build Static Web** | `npm`, bundler veya derleme adımı olmadan doğrudan tarayıcıda çalışma |

---

<h2 id="english">🇬🇧 English Version</h2>

**GearForge** is a client-side parametric gear design and print-load analysis application built with HTML5, Three.js, and WebAssembly. It provides a real-time 3D viewport, single/pair/coaxial gear modes, engineering calculations, drag-and-drop `.3mf` analysis, and print-ready `.stl` export.

### Features
- **100% Local WASM Engine:** All gear math, kinematics, mesh volume integration, and 3D-print load estimations run locally in `wasm/gear_engine.wasm` with zero server uploads.
- **Interactive 3D Viewport:** Orbit and zoom with your mouse, inspect the generated mesh, and watch gears spin in real time.
- **Gear Modes:** Single Gear, Side-by-Side Meshing Pair, and Coaxial Center-Mounted Compound Gear.
- **Hub Design:** Solid, Hollow, or Spoked hub (2–12 adjustable spokes) with configurable spoke width and center shaft bore.
- **Engineering & Rotation Math:** Pitch diameter, outer diameter, circumference ($2\pi R$), module ($m$), net cross-section area ($A$), volume ($V$), gear ratio, input/output RPM, peripheral speed, and total revolutions over time.
- **Drag & Drop `.3mf` Analysis:** Auto-detects slicer metadata (Bambu Studio, OrcaSlicer, PrusaSlicer, Cura) or lets you pick filament, infill pattern, infill %, walls, tolerance, and safety factor to estimate tooth bending load, max torque, static load, and tolerance loss.
- **STL Export & Bilingual UI:** Download print-ready `.stl` files and switch between Turkish and English instantly.
- **Zero Dependencies:** Local Three.js bundle — no `npm`, no bundlers, and no build step required.

### Installation
1. Clone the repository:
   ```bash
   git clone https://github.com/KaganAk71/GearForge.git
   ```
2. Start any static file server (e.g., Python):
   ```bash
   python3 -m http.server 8000
   ```
3. Open `http://localhost:8000` in your browser.

### Usage & Controls
- **Left Drag:** Orbit the 3D viewport.
- **Mouse Wheel:** Zoom in and out.
- **Gear Modes:** Switch between `Single`, `Pair`, and `Coaxial` from the top segmented control.
- **Presets:** Pick ready-made ratios such as `1:1`, `2:1`, `3:1`, and `4:1`.
- **Import `.3mf`:** Click the import button or drag and drop a slicer file to run load analysis.
- **Export STL:** Download the generated gear as a print-ready `.stl` model.
- **Theme & Language:** Toggle dark/light theme and `TR / EN` from the header buttons.

### Roadmap
- [x] Local WASM engineering engine
- [x] Single, meshing pair, and coaxial gear modes
- [x] Drag & drop `.3mf` load & tolerance analysis
- [ ] Browser Extension packaging (Manifest V3)
- [ ] Collaboration / Multi-player support

### 🤝 Contributing
Contributions are what make the open-source community an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.
1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

---

<h2 id="türkçe">🇹🇷 Türkçe Versiyon</h2>

**GearForge**, HTML5, Three.js ve WebAssembly ile geliştirilmiş, tamamen istemci tarafında çalışan yüksek performanslı bir parametrik dişli tasarım ve baskı yükü analiz uygulamasıdır. Gerçek zamanlı 3B görünüm, tek/çift/merkeze bağlı dişli modları, mühendislik hesaplamaları, sürükle-bırak `.3mf` analizi ve baskıya hazır `.stl` dışa aktarımı sunar.

### Özellikler
- **%100 Yerel WASM Motoru:** Tüm geometrik hesaplamalar, kinematik oranlar, mesh hacim entegrasyonu ve 3B baskı yük tahminleri tarayıcı içinde **WebAssembly (`wasm/gear_engine.wasm`)** ile çalışır; sunucuya hiçbir veri gönderilmez.
- **Etkileşimli 3B Görünüm:** Fare ile döndürün (orbit) ve yakınlaştırın; oluşturulan mesh'i inceleyin, dişlileri gerçek zamanlı dönerken izleyin.
- **Dişli Modları:** Tek Dişli, Yan Yana Çift ve **Merkeze Bağlı (Coaxial) Bileşik Dişli**.
- **Göbek / Orta Tasarımı:** **Dolu**, **Boş** veya **Çıtalı (2–12 adet ayarlanabilir kol)** göbek; ayarlanabilir çıta kalınlığı ve merkez mil deliği.
- **Mühendislik & Tur Hesaplama:** Bölüm çapı, dış çap, çevre ($2\pi R$), modül ($m$), net kesit alanı ($A$), hacim ($V$), çevrim oranı, giriş/çıkış RPM, çevresel hız ve süreye bağlı toplam tur sayısı.
- **Sürükle-Bırak `.3mf` Analizi:** Slicer (Bambu Studio, OrcaSlicer, PrusaSlicer, Cura) dosyalarındaki **filament, doluluk oranı, dolgu türü ve duvar sayısını otomatik algılar** veya manuel seçimle hesaplar; tolerans kaybı, diş başına yük, maksimum tork ve statik eksenel yük kapasitesini anlık tahmin eder.
- **STL Dışa Aktarım & Çift Dil:** 3B yazıcıya hazır `.stl` indirme ve Türkçe / İngilizce (`TR / EN`) anlık dil geçişi.
- **Sıfır Bağımlılık:** Yerel Three.js paketi sayesinde `npm` veya paketleyici (Webpack, Vite vb.) gerektirmez. Saf Vanilla JS.

### Kurulum
1. Repoyu klonlayın:
   ```bash
   git clone https://github.com/KaganAk71/GearForge.git
   ```
2. Herhangi bir statik sunucu ile başlatın:
   ```bash
   python3 -m http.server 8000
   ```
3. Tarayıcınızda `http://localhost:8000` adresine gidin.

### Kullanım & Kısayollar
- **Sol Tık + Sürükle:** 3B görünümü döndürün (orbit).
- **Fare Tekerleği:** Yakınlaştırma / uzaklaştırma.
- **Dişli Modları:** Üst segment kontrolünden `Tek / Çift / Coaxial` modları arasında geçiş yapın.
- **Hazır Oranlar:** Ön ayar menüsünden `1:1`, `2:1`, `3:1`, `4:1` oranlarını seçin.
- **`.3mf` İçe Aktarma:** Yük analizi için içe aktarma düğmesine tıklayın veya slicer dosyasını sürükleyip bırakın.
- **STL Dışa Aktarma:** Oluşturulan dişliyi baskıya hazır `.stl` modeli olarak indirin.
- **Tema & Dil:** Üst başlıktaki düğmelerle koyu/açık tema ve `TR / EN` dil geçişini yapın.

### Yol Haritası (Roadmap)
- [x] Yerel WASM mühendislik motorunun kurulması
- [x] Tek, yan yana çift ve merkeze bağlı dişli modları
- [x] Sürükle-bırak `.3mf` yük ve tolerans analizi
- [ ] Google Chrome & Edge Eklentisi (Manifest V3) paketlemesi
- [ ] Gerçek zamanlı çoklu oyuncu (Multiplayer) desteği

### 🤝 Nasıl Katkı Sağlanır?
Açık kaynak dünyasını yaşatan şey sizlerin katkılarıdır. İstediğiniz özelliği eklemekte özgürsünüz:
1. Projeyi Forklayın
2. Yeni bir dal (branch) açın (`git checkout -b ozellik/YeniOzellik`)
3. Yaptığınız değişiklikleri commit edin (`git commit -m 'Yeni bir özellik eklendi'`)
4. Dalınızı (branch) pushlayın (`git push origin ozellik/YeniOzellik`)
5. Bir **Pull Request (PR)** oluşturun.

---

<h2 id="star-history">📈 Star History</h2>

<a href="https://www.star-history.com/?repos=KaganAk71%2FGearForge&type=date&legend=top-left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/image?repos=KaganAk71/GearForge&type=date&theme=dark&legend=top-left" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/image?repos=KaganAk71/GearForge&type=date&legend=top-left" />
    <img alt="Star History Chart" src="https://api.star-history.com/image?repos=KaganAk71/GearForge&type=date&legend=top-left" />
  </picture>
</a>

---

## Destek / Support

Eğer bu projeyi beğendiyseniz sağ üstten `☆ Star` vererek destek olabilirsiniz!  
If you like this project, please consider giving it a `☆ Star` on GitHub to show your support!

<p>
  <a href="https://github.com/KaganAk71/GearForge/stargazers">
    <img src="https://img.shields.io/github/stars/KaganAk71/GearForge?style=social" alt="Star on GitHub" />
  </a>
</p>
