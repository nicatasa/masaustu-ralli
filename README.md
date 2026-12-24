# Masaüstü Ralli

Ofis masasının üstündə balaca oyuncaq maşınlarla çoxnəfərlik yarış. Brauzerdə açılır, qeydiyyat və yükləmə yoxdur: bir nəfər serveri işə salır, qalanlar linklə qoşulur.

![Ana səhifə: maşın və rəng seçimi, açıq otaqlar](docs/images/home.jpg)

- **12 nəfərə qədər** bir otaqda, boş yerləri botlar tutur, tək də oynamaq olar
- **3 rejim, 4 trek və 1 meydan**, 6 maşın, 5 silah, driftlə sürətlənmə
- **Zəif kompüterdə də axıcıdır**: 3D yoxdur, bütün oyun təxminən 300 KB-dır
- **Yeganə asılılıq `ws`**: verilənlər bazası və build addımı yoxdur

| | |
| --- | --- |
| ![Müdirin masası](docs/images/desk.jpg) | ![Çay süfrəsi](docs/images/tea.jpg) |
| Müdirin masası | Çay süfrəsi |
| ![Server otağı](docs/images/server.jpg) | ![Pizza qutusu, Bomba rejimi](docs/images/bomb.jpg) |
| Server otağı | Pizza qutusu, Bomba rejimi |

## Başlamaq

Node.js 20 və ya yuxarı lazımdır.

```bash
git clone https://github.com/nicatasa/masaustu-ralli.git
cd masaustu-ralli
npm install
npm start
```

Terminalda iki ünvan görünəcək: `http://localhost:5050` bu kompüter üçün, digəri eyni şəbəkədəki dostlar üçün.

Linux serverə PM2 ilə qurmaq: [docs/DEPLOY.md](docs/DEPLOY.md).

<details>
<summary>Dostlar qoşula bilmir (Windows)</summary>

Windows Firewall soruşanda Node.js üçün icazə verin (Private network) və ya portu administrator PowerShell-də açın:

```powershell
New-NetFirewallRule -DisplayName "Masaustu Ralli" -Direction Inbound -Protocol TCP -LocalPort 5050 -Action Allow
```

</details>

## Necə oynanılır

1. Adınızı yazın, maşın və rəng seçin, "Oyna" düyməsini basın. Açıq otaq varsa ora düşürsünüz, yoxdursa yenisi açılır.
2. Dəvət linkini dostlara göndərin.
3. Otaq sahibi rejimi və treki seçib yarışı başladır.

| Düymə | Nə edir |
| --- | --- |
| Oxlar və ya `W` `A` `S` `D` | qaz, əyləc, sükan |
| `Boşluq` | drift |
| `Shift`, `E` və ya `Enter` | silahı işlət |
| `R` | yola qayıt |
| `1`-`8` | tez söz at |
| `M`, `H` | səs, kömək |

Döngədə drift düyməsini saxlayın. Maşının ətrafındakı halqa sarı və ya qırmızı olanda buraxsanız, sürət alırsınız.

Telefonda ekran düymələri var, qaz avtomatikdir. Gamepad dəstəyi də var, amma bəzi brauzerlər onu yalnız HTTPS və ya `localhost` ünvanında açır.

### Rejimlər

- **Yarış**: 2, 3 və ya 5 dövrəni birinci bitirən qalibdir. Ondan sonra qalanların finişə çatmaq üçün 25 saniyəsi var.
- **Sonuncu çıxır**: ilk 25 saniyədən sonra hər 13 saniyədə sonuncu maşın oyundan çıxır.
- **Bomba**: bombanı toxunub başqasına ötürün, 20 saniyəyə partlayır. Axıra qalan udur.

### Silahlar

| Silah | Təsiri |
| --- | --- |
| Qəhvə | güclü sürətlənmə |
| Dağılmış çay | arxanıza tökülür, üstündən keçən fırlanır |
| Rezin | irəli atılır, öndəki maşını izləyir |
| Qovluq | bir zərbəni saxlayır |
| Deadline | sizdən öndə olan hamını yavaşladır |

Xallar otaqda yarışdan yarışa yığılır. Ən yaxşı dövrələr `data/records.json` faylında qalır və ana səhifədə "Ofis rekordları" kimi görünür.

## Necə işləyir

Oyunun gedişini server saniyədə 60 addımla hesablayır. Brauzer eyni fizika kodunu işlədir: öz maşınınızı dərhal hərəkət etdirir, serverin cavabı gələndə fərqi hiss olunmadan düzəldir. Ona görə şəbəkə gecikəndə də sükan dərhal cavab verir.

Trek bir dəfə, hissə-hissə çəkilir: hər kadrda bir az, ona görə zəif kompüter də donmur. Maşınlar da hazır şəkillərə çevrilir. Sonra hər kadr bu şəkillərin Canvas 2D-də köçürülməsidir. Kompüter çatdırmasa, qrafika özü "Yüngül" səviyyəyə keçir və bir gün belə qalır.

```
shared/   treklər, fizika və qaydalar, botlar (server və brauzer eyni kodu işlədir)
server/   statik fayllar, otaqlar, simulyasiya, rekordlar
public/   interfeys, render, səs, idarəetmə
test/     fizika, şəbəkə və server testləri
docs/     deploy sənədi, şəkillər
```

### Yeni trek

`shared/tracks.js` faylındakı `DEFS` siyahısına nöqtələr (`pts`), yolun eni və əşyaların siyahısı ilə yeni trek əlavə edin. Əşyaları oyun özü yoldan kənara düzür. Rəng və fon `public/js/bake.js` faylındakı `THEMES` obyektindədir. `npm test` yolun masadan çıxmadığını və botların finişə çatdığını yoxlayır; bunun üçün əlavə test yazmaq lazım deyil.

## Oyun tutulursa

Hər yarışdan sonra server logunda səbəbi göstərən sətirlər çıxır:

```
[ABCD] yarış bitdi | server: tutulma yoxdur
[ABCD] Nijat: 60 fps | kompüter: 0 yavaş kadr, ən uzunu 18 ms | şəbəkə: 0 fasilə, ən uzunu 0 ms, ping ən çox 6 ms
```

- **kompüter**: həmin oyunçunun brauzeri çatdırmır. Qrafikanı "Yüngül" edin, brauzerdə hardware acceleration açıq olsun.
- **şəbəkə**: Wi-Fi və ya VPN fasiləsi. Hamıda eyni anda olubsa, səbəb serverdir.
- **server**: maşın yüklənib və prosesə vaxt çatmır.

## Developer üçün

```bash
npm run dev    # fayl dəyişəndə server yenidən başlayır
npm test
```

Port `PORT` mühit dəyişəni ilə dəyişir, standart dəyər `5050`-dir.

Oyunda hesab və parol yoxdur: ünvanı bilən hər kəs qoşula bilər. Ofis şəbəkəsi üçün nəzərdə tutulub.

## Şriftlər

[Onest](https://fonts.google.com/specimen/Onest) və [Paytone One](https://fonts.google.com/specimen/Paytone+One), SIL Open Font License 1.1.
