# Linux serverə deploy (PM2, HTTP)

Lazımdır: Node.js 20 və ya yuxarı, PM2. Verilənlər bazası və build addımı yoxdur.

Nümunələrdə `USER` və `SERVER_IP` yerinə öz məlumatlarınızı yazın.

## 1. İlk quraşdırma

Serverdə qovluq yaradın:

```bash
sudo mkdir -p /opt/masaustu-ralli
sudo chown $USER /opt/masaustu-ralli
```

Öz kompüterinizdə layihə qovluğunda faylları göndərin (`node_modules` və `.local` lazım deyil):

```powershell
scp -r package.json package-lock.json ecosystem.config.cjs public server shared USER@SERVER_IP:/opt/masaustu-ralli/
```

Serverdə işə salın:

```bash
cd /opt/masaustu-ralli
npm ci --omit=dev
pm2 start ecosystem.config.cjs
pm2 save
```

Server yenidən yüklənəndə oyun özü qalxsın deyə `pm2 startup` yazın və ekrana çıxardığı əmri icra edin. Bunu əvvəl başqa layihə üçün etmisinizsə, təkrar lazım deyil.

## 2. Portu açmaq

Oyun `5050` portunda işləyir (`ecosystem.config.cjs` faylında yazılıb).

Ubuntu / Debian:

```bash
sudo ufw allow 5050/tcp
```

CentOS / RHEL / Rocky:

```bash
sudo firewall-cmd --permanent --add-port=5050/tcp
sudo firewall-cmd --reload
```

Server buluddadırsa, provayderin panelində (Security Group) də bu portu açın.

## 3. Yoxlamaq

Serverdə (`200` görünməlidir):

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5050
```

Sonra brauzerdə açın: `http://SERVER_IP:5050`

## Subdomain və HTTPS (Nginx)

Serverdə başqa saytlar da varsa, oyun öz subdomain-ində onların yanında işləyə bilər. DNS-də subdomain üçün serverin IP-sinə `A` yazısı əlavə edin. Bu halda 2-ci addım lazım deyil. Oyunu `--env public` ilə işə salın, onda `5050` portuna yalnız Nginx qoşula bilir:

```bash
pm2 start ecosystem.config.cjs --env public && pm2 save
```

Yeniləmədə də eynisi: `pm2 restart ecosystem.config.cjs --env public --update-env`.

`/etc/nginx/conf.d/ralli.conf` (`ralli.example.com` yerinə öz ünvanınız):

```nginx
server {
    listen 80;
    server_name ralli.example.com;

    location / {
        proxy_pass http://127.0.0.1:5050;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 60s;
    }
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d ralli.example.com
```

- `Host` olmasa, server brauzerlərin qoşulmasını rədd edir.
- `X-Forwarded-For` olmasa, hamı bir ünvandan gəlmiş sayılır və eyni anda cəmi 40 nəfər qoşula bilir, IP bloku da işləmir. Server bu başlığa yalnız proksi elə həmin kompüterdə işləyəndə inanır.

## Yeniləmə

Öz kompüterinizdə:

```powershell
scp -r package.json package-lock.json ecosystem.config.cjs public server shared USER@SERVER_IP:/opt/masaustu-ralli/
```

Serverdə:

```bash
cd /opt/masaustu-ralli
npm ci --omit=dev
pm2 restart ecosystem.config.cjs --update-env
```

Restart gedən yarışları və açıq otaqları bağlayır. Rekordlar, günün yarışı və həftənin cədvəli `data` qovluğunda qalır, onu silməyin.

Günün yarışı və həftə Bakı vaxtı ilə gecə yarısı dəyişir. Saat qurşağı `ecosystem.config.cjs` faylında `TZ` dəyəridir, serverin öz saatına toxunmaq lazım deyil.

## Admin səhifəsi

Kimin oynadığını göstərir, oyunçunu çıxarır və ya bloklayır, adını sıfırlayır, otağı bağlayır, adı cədvəllərdən silir, hamıya elan göndərir. Limitlər və qadağan sözlər də oradadır. Ünvanı və parolu `data/admin.txt` faylındadır: birinci sətir ünvan, ikinci sətir parol. Fayl yoxdursa, səhifə də yoxdur.

```bash
cd /var/www/masaustu-ralli && mkdir -p data
printf '%s\n%s\n' "usta-$(openssl rand -hex 5)" "$(openssl rand -base64 24)" > data/admin.txt
chmod 600 data/admin.txt && cat data/admin.txt
```

Səhifə `https://SAYT/BİRİNCİ-SƏTİR` ünvanında açılır. Faylı dəyişəndə restart lazım deyil. Ünvan ən azı 8 işarə (latın hərfləri, rəqəm, `-`, `_`), parol ən azı 16 işarə olmalıdır.

- Səhv parolu bir IP-dən 10 dəfə yazmaq olar, sonra 15 dəqiqə gözləmək lazımdır.
- Blok ya yalnız cihaza, ya da bütün IP-yə aid olur. Cihaz bloku başqalarına toxunmur, amma brauzerin yaddaşını silən adam qayıda bilər. IP bloku eyni evdən, ofisdən və ya mobil operatordan olan başqalarını da bağlayır.
- Bloklar, sözlər və limitlər `data/guard.json` faylında qalır, restart onları silmir.
- Yeniləmədən əvvəl "Yeni yarışlar" düyməsi ilə dayandırın və gedən yarışların bitməsini gözləyin. Sonra yenidən açmağı unutmayın.
- Səhifə oyunçuların IP-sini göstərir. Çıxanların siyahısı 24 saat yalnız yaddaşda, bloklananların IP-si isə blok bitənə qədər faylda qalır.

## Başqa port

Öz kompüterinizdə `ecosystem.config.cjs` faylında `PORT` dəyərini dəyişin və "Yeniləmə" addımlarını təkrarlayın. Faylı yalnız serverdə dəyişsəniz, növbəti yeniləmə onu köhnə dəyərlə əvəz edəcək.

Yeni portu firewall-da da açın.

## Problem olsa

- **Loglar:** `pm2 logs masaustu-ralli`
- **Səhifə açılmır:** 3-cü addımdakı `curl` `200` verirsə, səbəb firewall-dur.
- **Port məşğuldur:** `sudo ss -ltnp | grep 5050` portu kimin tutduğunu göstərir.
- **Çox adam bir yerdən qoşula bilmir:** admin səhifəsində "Bir IP-dən qoşulma" limitini artırın.
- **Otaq tapılmır:** `ecosystem.config.cjs` faylında `instances` dəyəri `1` qalmalıdır. Otaqlar yaddaşda saxlanılır, nüsxələr bir-birinin otağını görmür.
