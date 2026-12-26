# pdf2mdconvert

[Uygulamayı aç](https://pdf2mdconvert.pages.dev/) · [Örnek PDF](https://pdf2mdconvert.pages.dev/ornek.pdf)

PDF belgelerini tarayıcıda UTF-8 Markdown dosyalarına dönüştüren Türkçe bir web uygulaması. Dosyaları ZIP olarak indirebilir, uzun bir dönüşümü duraklatabilir ve o ana kadar tamamlanan sayfaları alabilirsiniz.

## Kullanım

1. Bir PDF seçin veya **Örnek PDF ile dene** düğmesini kullanın.
2. Tüm sayfaları veya `1-10, 15, 20-30` gibi bir aralığı seçin.
3. **Otomatik (Türkçe)** modu metin katmanını okur. Gerektiğinde taranmış sayfalarda OCR kullanır. Metin katmanı hatalıysa tüm sayfalarda Türkçe veya İngilizce OCR seçebilirsiniz.
4. **Dönüştür** düğmesine basın. Sonucu sayfa sayfa kontrol edin.
5. **ZIP indir** ile tek bir Markdown dosyası, sayfa başına bir dosya veya 100’er sayfalık gruplar alın.

Projeyi faydalı bulduysanız GitHub’da **Star** düğmesiyle destekleyebilirsiniz.

## Gizlilik ve büyük belgeler

**Hızlı mod** başlangıçta kapalıdır. PDF seçtikten sonra veya dönüşüm sürerken açabilirsiniz. OCR ile okunan sayfaların arasındaki beklemeyi en fazla 750 ms’den 80 ms’ye düşürür. Sayfa çözünürlüğü, dil modeli ve eşzamanlı işlem sayısı değişmez. İşlemci kullanımı artabilir. Metin katmanından doğrudan okunan sayfalara etkisi yoktur.

- PDF, parola ve dönüştürülen metin sunucuya gönderilmez. **Paylaş** düğmesi yalnızca uygulamanın herkese açık adresini paylaşır.
- Tarayıcı izin verirse son işin metni ve ilerleme bilgisi IndexedDB’de saklanır. Aynı tarayıcıda aynı dosyayı tekrar seçerek devam edebilirsiniz. Paylaşılan bir cihaz kullanıyorsanız işlemin sonunda dosyayı kaldırın.
- Kayıt, dosyayı kaldırınca, yeni bir dönüştürme başlatınca veya son işlemden 24 saat geçtikten sonra uygulamayı yeniden açınca silinir.
- Uygulama PDF’yi parçalar hâlinde okur, sayfaları sırayla işler ve ZIP’i ayrı bir Web Worker içinde sıkıştırır. Taranmış belgeler işlemci ve belleği daha fazla kullanır. Süre cihaz ve sayfa içeriğine göre değişir.
- Görseller Markdown’a eklenmez. OCR, karmaşık tablolar, çok sütunlu metinler ve başlıklar için önizlemeyi kontrol edin.

## Yerel çalıştırma

Güncel bir tarayıcı ve statik HTTP sunucusu yeterlidir. Python 3 ile depo kökünde şu komutu çalıştırın.

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory public
```

[localhost:8080](http://localhost:8080) adresini açın. Derleme adımı gerekmez. Statik barındırma için yalnızca `public/` klasörünü yayımlayın. Kendi kopyanızda `index.html` içindeki GitHub, canonical ve Open Graph bağlantılarını güncelleyin.

## Testler

Node.js 22 veya daha güncel bir sürümle depo kökünde çalıştırın.

```sh
node --test tests/converter.test.mjs
```

Tarayıcıda OCR kontrolü için üç sayfalık örneği otomatik modda dönüştürün. Üçüncü sayfa görüntüdür. Önizlemede “İstanbul ışık içinde kaldı.” cümlesini arayın.

## Kullanılan bileşenler

[PDF.js](https://github.com/mozilla/pdf.js) PDF sayfalarını okur. [Tesseract.js](https://github.com/naptha/tesseract.js) taranmış metinleri tanır. [fflate](https://github.com/101arrowz/fflate) ZIP dosyasını oluşturur. Bu bileşenler, dil modelleri ve yazı tipleri [public/lib](public/lib) içinde ilgili lisans ve bildirimlerle birlikte sunulur.
