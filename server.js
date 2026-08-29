const express = require('express');
const cors = require('cors');
const pc = require('picocolors')
const os = require('os')
const path = require('path')

require('dotenv').config();

const app = express();  
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/static', express.static(path.join(__dirname, 'static')))
const HOST = process.env.HOST || os.hostname();
const PORT = process.env.PORT || 5000;
const API_KEY = process.env.API_KEY || 'none';
const NAME = process.env.NAME || 'none';
const NICK = process.env.NICK || 'none';
const LIMIT = process.env.LIMIT || 100;
const START_DATE = process.env.START_DATE || 'none';
const END_DATE = process.env.END_DATE || 'none';


if (!API_KEY || API_KEY === 'none') {
    console.error(pc.red("[!] Api key tanımlanmamış! sunucu başlatılamıyor..."));
    process.exit(1)
};
const isReplaceActive = NAME !== 'none' && NICK !== 'none';
const isDateRangeActive = START_DATE !== 'none'

if (isReplaceActive) {
    console.log(pc.cyan(`[i] İsim gizleme modu aktif: '${NAME}' -> '${NICK}' olarak değiştirilecek.`));
}
if (isDateRangeActive) {
    console.log(pc.cyan(`[i] Tarih aralığı filtreleme aktif: ${START_DATE} - ${END_DATE !== 'none' ? END_DATE : "Sınırsız (Güncel)"}`));
}

console.log(pc.green(`[+] API Key: ${API_KEY}`)) 

// Başlangıçta tüm listeyi çekicek
let lastDonateID = "";
let lastRewardID = "";
let donates = []
let pendingDonates = []
let pendingRewards = []
let totalDonates = 0

async function fetchAndProcessDonates() {
    let initial = true; // Döngü bayrağı

    // processDonates fonksiyonunu güncelledik: isInitial parametresi alıyor
    async function processDonates(rawDonations, isInitial) {
        let filteredDonations = rawDonations;
        
        if (isDateRangeActive) {
            let startDateObj = new Date(START_DATE);
            startDateObj.setHours(0, 0, 0, 0);
            let endDateObj = END_DATE !== 'none' ? new Date(END_DATE) : null;
            if (endDateObj) endDateObj.setHours(23, 59, 59, 999);
            filteredDonations = rawDonations.filter(s => {
                let donateDate = new Date(s.date);
                let isAfterStart = donateDate >= startDateObj;
                let isBeforeEnd = endDateObj ? (donateDate <= endDateObj) : true;
                return isAfterStart && isBeforeEnd;
            });
        }

        // Eğer sonradan (izleme modunda) yeni bağış geldiyse, kronolojiyi bozmamak için ters çevir
        if (!isInitial) {
            filteredDonations.reverse();
        }

        for (let s of filteredDonations) {
            let donate = {
                id: s._id,
                date: new Date(s.date).toLocaleDateString('tr-TR',{
                    day:'numeric',
                    month:'long',
                    year:'numeric'
                }),
                nick: s.nickName 
                ? (isReplaceActive && s.nickName.toLowerCase().includes(NAME.toLowerCase()) 
                    ? s.nickName.replace(new RegExp(NAME, 'gi'), NICK) 
                    : s.nickName) 
                : "Anonim",
                message: s.message 
                ? (isReplaceActive && s.message.toLowerCase().includes(NAME.toLowerCase()) 
                    ? s.message.replace(new RegExp(NAME, 'gi'), NICK) 
                    : s.message) 
                : "",
                amount: s.amount
            };

            if (s.nickName.toLowerCase() != 'bynogame') {
                totalDonates += s.amount;
            };

            // KÜMELERE EKLEME AYARI BURADA:
            if (isInitial) {
                donates.push(donate); // İlk çekimde normal listeye ekle
            } else {
                donates.unshift(donate); // Yeni geleni tüm listenin en başına (üstüne) ekle
                pendingDonates.push(donate); // Widget'ın okuyabilmesi için bekleyenlere ekle
            }
        };
    };

    while (true) {
        if (initial) {
            let donations = [];
            let i = 0;
            while (true) {
                try {
                    i++;
                    let res = await fetch(`https://api.bynogame.com/streamer/donatelist/${API_KEY}?filters=status:1&sort=date:-1&limit=${LIMIT}&page=${i}`,{
                        method: 'GET',
                        headers: { "Accept": "application/json" }
                    });
                    if (!res.ok) throw new Error(pc.red(`HTTP Hatası; Kod: ${res.status}`));
                    let payload = await res.json();
                    console.log(pc.green(`[+] Sayfa ${i} den ${payload.data.size} adet donate çekildi`));
                    donations = donations.concat(payload.data.data);
                    if (payload.data.size < LIMIT) break; 
                } catch (error) {
                    console.error(pc.red(`[!] Hata oluştu: ${error.message}`));
                    break;
                }
            }

            // Gelenleri ilk modda (isInitial = true) işle
            await processDonates(donations, true);

            if (donates.length > 0) {
                lastDonateID = donates[0].id;
            } else {
                lastDonateID = "Bulunamadı (0 Bağış)";
            }

            console.log(pc.green(`[+] İlk çekim bitti! Toplam: ${donates.length} adet donate işlendi.`));
            console.log(pc.yellow(`[!] Son donate ID: ${lastDonateID}`));
            console.log(pc.cyan(`[i] İzleme moduna geçiliyor... (10 saniyede bir kontrol edilecek)`));
            
            initial = false; // İzleme moduna geç
        } else {
            // 2. AŞAMA: İZLEME MODU (Sadece ilk sayfayı kontrol et)
            await new Promise(resolve => setTimeout(resolve, 10000)); // API'yi yormamak için 10 saniye bekle

            try {
                let res = await fetch(`https://api.bynogame.com/streamer/donatelist/${API_KEY}?filters=status:1&sort=date:-1&limit=10&page=1`,{
                    method: 'GET',
                    headers: { "Accept": "application/json" }
                });
                if (!res.ok) continue;

                let payload = await res.json();
                let latestDonations = payload.data.data;
                
                if (!latestDonations || latestDonations.length === 0) continue;

                let newItems = [];
                for (let s of latestDonations) {
                    if (s._id === lastDonateID) break; // Eski (bildiğimiz) bağışa denk gelince dur
                    newItems.push(s);
                }

                if (newItems.length > 0) {
                    // Yeni gelenleri izleme modunda (isInitial = false) işle
                    await processDonates(newItems, false);
                    
                    lastDonateID = latestDonations[0]._id; // Son ID'yi güncelle
                    console.log(pc.yellow(`[!] YENİ BAĞIŞ GELDİ! ${newItems.length} adet bağış pending listesine eklendi.`));
                }
            } catch (error) {
                console.error(pc.red(`[!] İzleme döngüsünde hata: ${error.message}`));
            }
        }
    }
}

async function baslat() {
    console.log("Bağışlar çekilmeye başlanıyor...");
    await fetchAndProcessDonates(); // İşlemin bitmesini bekler
    console.log(`Tüm bağış çekme işlemleri bitti! Toplam donates eleman sayısı: ${donates.length}`);
    
    // Eğer donates doluysa ilk elemanı görelim
    if (donates.length > 0) {
        console.log("Örnek bağış:", donates[0]);
    } else {
        console.log(pc.red("[!] Uyarı: donates dizisi boş döndü! API yanıtını veya tarih filtrelerini kontrol et."));
    }
}


baslat();
// Api Rotaları
app.post('/api/rewards',(req,res) =>{
    const payload = req.body;
    
    if (!payload || !payload.id) {
        return res.status(400).json({
            success:false,
            statusCode:400,
            error: 'Veri belirtilmedi veya id geçersiz'
        });
    };

    const isAlreadyQueued = pendingRewards.some(item => item.id === payload.id);
    if (isAlreadyQueued || payload.id === lastRewardID) {
        return res.status(409).json({
            success: false,
            error: 'Bu ödül zaten kuyrukta veya işlendi.'
        });
    };
    pendingRewards.push({
        id: payload.id,
        event: payload.event,
        title: payload.title,
        username: payload.username,
        user_id: payload.user_id,
        channel_id: payload.channel_id,
        input: payload.input || 'None',
        color: payload.color || '#00f2fe',
        channel_chat_id: payload.channel_chat_id,
        createdAt: new Date().toISOString()
    });
    console.log(`[KICK REWARD] ${payload.username} -> "${payload.title}" kullandı. (ID: ${payload.id})`);
    return res.status(201).json({
        success:true,
        message:'Ödül başarıyla kuyruğa eklendi',
        id: payload.id,
        queue_size: pendingRewards.length
    });
});

app.get('/api/status', (req,res) => {
    res.json({
        status: 'online',
        message: 'Nexus Widget API aktif ve çalışıyor!',
        timestrap: new Date()
    });
});

app.get('/api/donates', (req, res) => {
    const scope = req.headers['scope'];
    if (!scope) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            error: 'Scope belirtilmedi'
        });
    }
    else if (scope == 'pending') {
        return res.status(200).json({
            success: true,
            statusCode: 200,
            scope: 'pending',
            count: pendingDonates.length,
            data: pendingDonates
        });
    }
    else if (scope === 'full') {
        return res.status(200).json({
            success: true,
            statusCode: 200,
            scope: 'full',
            count: donates.length,
            data: donates
        });
    }
    else {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            error: 'Geçersiz scope'
        });
    };
});

app.get('/api/rewards', (req, res) => {
    return res.status(200).json({
        success: true,
        data: pendingRewards
    });
});

app.delete('/api/donates',(req,res) =>{
    const scope = req.headers['scope'];
    const id = req.headers['id'];
    if (!scope) {
        return res.status(400).json({
            success: false,
            error: 'Scope belirtilmedi',
            statusCode: 400
        });
    }
    else if (scope == 'pending') {
        if (!id) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                error: 'Id belirtilmedi'
            });
        };
        const initialLenght = pendingDonates.length;
        pendingDonates = pendingDonates.filter(item => item.id !== id);
        if (pendingDonates.length < initialLenght) {
            return res.status(200).json({
                success: true,
                statusCode: 200,
                scope: 'pending',
                message: `ID: ${id} pending listesinden silindi`
            });
        } else {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                scope: 'pending',
                error: `ID: ${id} pending listesinde bulunamadı`
            });
        }
    }
    else {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            error: 'Geçersiz scope'
        })
    }

});
app.delete('/api/rewards', (req, res) => {
    const targetId = req.headers['id'];

    if (!targetId) {
        return res.status(400).json({
            success: false,
            message: 'Silinecek reward id başlığı eksik.'
        });
    }

    pendingRewards = pendingRewards.filter(item => item.id !== targetId);
    lastRewardID = targetId;

    return res.json({
        success: true,
        message: `Ödül (${targetId}) silindi.`,
        last_id: lastRewardID
    });
});


// Html Rotaları
app.get('/donates',(req,res) =>{
    res.sendFile(path.join(__dirname,'templates','donates.html'));
});

app.get('/rewards',(req,res) =>{
    res.sendFile(path.join(__dirname,'templates','rewards.html'))
})

app.listen(PORT,() =>{
    console.log(pc.green(`[+] Nexus Widget ${HOST}:${PORT} üzerinde çalışıyor!`))
})
