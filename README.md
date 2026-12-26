# Masaüstü Ralli

Ofis masasının üstündə balaca oyuncaq maşınlarla çoxnəfərlik yarış. Brauzerdə açılır, qeydiyyat və yükləmə yoxdur: bir nəfər serveri işə salır, qalanlar linklə qoşulur.

![Ana səhifə: maşın və rəng seçimi, günün yarışı, açıq otaqlar](docs/images/home.jpg)

- **12 nəfərə qədər** bir otaqda, boş yerləri botlar tutur, tək də oynamaq olar
- **5 rejim**: yarış, sonuncu çıxır, bomba, kağız topla futbol və kubok. İstəsəniz, şöbə şöbəyə qarşı
- **5 trek və 2 meydan**, üstəlik özünüzün çəkdiyi yol, 6 maşın, 7 silah, driftlə sürətlənmə
- **Günün yarışı və həftənin çempionu**: rəqabət yarışlar arasında da davam edir
- **Böyük ekran**: yarış iclas otağının televizorunda gedir, telefonlar pult olur
- **Zəif kompüterdə də axıcıdır**: 3D yoxdur, bütün oyun təxminən 440 KB-dır
- **Yeganə asılılıq `ws`**: verilənlər bazası və build addımı yoxdur

| | |
| --- | --- |
| ![Müdirin masası, yola pişik pəncəsi vurur](docs/images/desk.jpg) | ![Çay süfrəsi, telefona zəng gəlir](docs/images/tea.jpg) |
| Müdirin masası: pişik də oynayır | Çay süfrəsi: müdir zəng edir |
| ![Server otağı](docs/images/server.jpg) | ![Yeni il masası, buzlu yol](docs/images/ny.jpg) |
| Server otağı | Yeni il masası: yol buzludur |
| ![Pizza qutusu, Bomba rejimi](docs/images/bomb.jpg) | ![Kağız topla futbol](docs/images/ball.jpg) |
| Bomba | Kağız top |
| ![Kubokun sonu, kitablardan pyedestal](docs/images/podium.jpg) | ![Yol çəkmək pəncərəsi](docs/images/draw.jpg) |
| Kubokun sonu | Öz trekinizi çəkin |
| ![Televizorda bütün trek və QR kod](docs/images/tv.jpg) | ![Saxta hesabat cədvəli](docs/images/boss.jpg) |
| Böyük ekran | Müdir gələndə |

## Başlamaq

Oyun [ralli.aliyev.dev](https://ralli.aliyev.dev) ünvanında açıqdır. Orada yerlər dolubsa, növbə gözləyə və ya oyunu özünüzdə qura bilərsiniz.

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
3. Otaq sahibi, yəni ora birinci gələn, rejimi və treki seçib yarışı başladır. Əlaqəsi kəsilsə, qayıdana qədər onu növbəti adam əvəz edir.

| Düymə | Nə edir |
| --- | --- |
| Oxlar və ya `W` `A` `S` `D` | qaz, əyləc, sükan |
| `Boşluq` | drift |
| `Shift`, `E` və ya `Enter` | silahı işlət |
| `R` | yola qayıt |
| `1`-`8` | tez söz at |
| `M`, `H` | səs, kömək |
| `Esc` | müdir gəlir: ekrana hesabat cədvəli çıxır, maşını bot sürür. Yenə `Esc` basanda sükan sizdədir |
| `Y` | günün yarışını yenidən başlat |

Döngədə drift düyməsini saxlayın. Maşının ətrafındakı halqa sarı və ya qırmızı olanda buraxsanız, sürət alırsınız.

Telefonda ekranda Qaz və Geri düymələri var, istəsəniz, otaqda avtomatik qazı yandırın. Necə döndərəcəyinizi otaqda özünüz seçirsiniz: coystik, sükan, düymələr və ya telefonu əymək (yalnız HTTPS ünvanında). Gamepad dəstəyi də var, amma bəzi brauzerlər onu yalnız HTTPS və ya `localhost` ünvanında açır.

### Rejimlər

- **Yarış**: 2, 3 və ya 5 dövrəni birinci bitirən qalibdir. Ondan sonra qalanların finişə çatmaq üçün 25 saniyəsi var.
- **Sonuncu çıxır**: ilk 25 saniyədən sonra hər 13 saniyədə sonuncu maşın oyundan çıxır.
- **Bomba**: bombanı toxunub başqasına ötürün, 20 saniyəyə partlayır. Axıra qalan udur.
- **Kağız top**: iki komandanın futbolu, 3 dəqiqə. 5 qol vuran dərhal udur. Heç-heçə olanda bir dəqiqə də oynanılır, ilk qol həll edir.
- **Kubok**: dörd trek dalbadal, xallar toplanır. Birinci treki siz seçirsiniz, qalanını püşk. Sonda ilk üç yer kitablardan yığılmış pyedestala qalxır.

Lobbidə dörd əlavəni açıb bağlamaq olar:

- **Silahlar**: bağlı olanda yolda qutu olmur.
- **Komanda**: iki tərəf yarışır, hər kəsin xalı öz komandasına yazılır. Bir tərəfdə adam azdırsa, onların xalı mütənasib artırılır ki, şans bərabər olsun. Komandalı bombada axıra maşını qalan tərəf udur. Şöbələrin adını özünüz verirsiniz. Kağız top həmişə komandalıdır.
- **Canlı masa**: pişik yola pəncə vurur, zəng gələn telefon titrəyib maşınları itələyir. Pəncənin düşəcəyi yeri qırmızı halqa əvvəlcədən göstərir.
- **Gizli otaq**: otaq ana səhifədəki siyahıda görünmür, "Oyna" düyməsi də ora aparmır. Yalnız link və ya kodla qoşulurlar. Gizlədəndə otağın kodu dəyişir, ona görə linki ondan sonra göndərin.

### Treklər

Müdirin masası, Çay süfrəsi, Server otağı, İclas lövhəsi və Yeni il masası. Sonuncuda yol buzludur: maşın gec dayanır, döngədə çox sürüşür.

"Öz trekimiz" kartında yolu siçanla və ya barmaqla özünüz çəkirsiniz. Start xəttini, qutuları və əşyaları oyun düzür. Çəkdiyiniz yolda dövrə rekordu yazılmır.

### Silahlar

| Silah | Təsiri |
| --- | --- |
| Qəhvə | güclü sürətlənmə |
| Dağılmış çay | arxanıza tökülür, üstündən keçən fırlanır |
| Rezin | irəli atılır, öndəki maşını izləyir |
| Qovluq | bir zərbəni saxlayır |
| Deadline | sizdən öndə olan hamını yavaşladır |
| Toplantı dəvəti | öndəki maşını 2 saniyə dayandırır |
| Reply all | öndəki maşınla yerinizi dəyişir |

Yarışda geridə qalanlara daha güclü silahlar düşür. Meydanda "öndəki" yoxdur: bombada dəvət ən yaxın, Reply all isə ən uzaq maşına gedir, futbolda hər ikisi topa ən yaxın olan rəqibə.

### Böyük ekran

1. Televizora qoşulmuş kompüterdə oyunu açın, "Böyük ekran" düyməsini basın.
2. Telefonun kamerasını ekrandakı QR koda tutun, telefon pult olacaq. Pultda standart üsul düymələrdir: sol əllə döndərir, sağ əllə qaz verirsiniz.
3. Yarışı birinci qoşulan adam öz telefonundan başladır.

Televizordakı kompüterdə ekran qoruyucusunu və yuxu rejimini söndürün, oyun ekranı özü açıq saxlaya bilmir.

### Hər gün və hər həftə

- **Günün yarışı**: hər gün hamıya eyni trek və eyni maşın, silahsız 2 dövrə. İstədiyiniz vaxt təkbaşına sürürsünüz, yanınızda həmkarların ən yaxşı cəhdləri yarı şəffaf maşın kimi gedir.
- **Həftənin çempionu**: bazar ertəsindən bazar gününə qədər ən azı iki nəfərin sürdüyü yarışların xalları toplanır. Birinci olan növbəti həftə maşınında tac gəzdirir.
- **Mükafatlar**: hər yarışdan sonra "Drift ustası", "Masadan ən çox düşən", "Ən nəzakətli sürücü" kimi adlar verilir.
- **Rekordlar**: hər trekin ən yaxşı dövrələri.

Bunlar `data` qovluğundakı `records.json`, `daily.json` və `week.json` fayllarında qalır. Hesab yoxdur, insanlar adla tanınır, ona görə hər dəfə eyni adla girin.

## Necə işləyir

Oyunun gedişini server saniyədə 60 addımla hesablayır. Brauzer eyni fizika kodunu işlədir: öz maşınınızı dərhal hərəkət etdirir, serverin cavabı gələndə fərqi hiss olunmadan düzəldir. Ona görə şəbəkə gecikəndə də sükan dərhal cavab verir.

Trek bir dəfə, hissə-hissə çəkilir: hər kadrda bir az, ona görə zəif kompüter də donmur. Maşınlar da hazır şəkillərə çevrilir. Sonra hər kadr bu şəkillərin Canvas 2D-də köçürülməsidir. Kompüter çatdırmasa, qrafika özü "Yüngül" səviyyəyə keçir və bir gün belə qalır.

```
shared/   treklər, fizika və qaydalar, botlar (server və brauzer eyni kodu işlədir)
server/   statik fayllar, otaqlar, simulyasiya, rekordlar, günün yarışı, həftənin cədvəli
public/   interfeys, render, səs, idarəetmə
test/     fizika, şəbəkə və server testləri
docs/     deploy sənədi, şəkillər
```

### Yeni trek

`shared/tracks.js` faylındakı `DEFS` siyahısına nöqtələr (`pts`), yolun eni və əşyaların siyahısı ilə yeni trek əlavə edin. Əşyaları oyun özü yoldan kənara düzür. Rənglər `public/js/bake.js` faylındakı `THEMES` obyektindədir. `npm test` yolun masadan çıxmadığını və botların finişə çatdığını yoxlayır; bunun üçün əlavə test yazmaq lazım deyil.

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

Oyunda hesab və parol yoxdur: ünvanı bilən hər kəs qoşula bilər. Söyüş olan adlar qəbul edilmir (`shared/rude.js`), amma bu, sadə filtrdir.

Serverin sahibi üçün gizli ünvanda admin səhifəsi var, necə açıldığı [docs/DEPLOY.md](docs/DEPLOY.md) faylındadır.

## Lisenziya

Oyunun kodu [MIT](LICENSE) lisenziyası ilə açıqdır: istifadə etmək, dəyişmək və paylamaq olar, müəllif qeydi saxlanmalıdır.

Şriftlərin öz lisenziyası var:
[Onest](https://fonts.google.com/specimen/Onest) və [Paytone One](https://fonts.google.com/specimen/Paytone+One), SIL Open Font License 1.1. Mətnləri `public/fonts/` qovluğundadır.
