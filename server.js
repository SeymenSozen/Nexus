const express = require('express');
const cors = require('cors');
const pc = require('picocolors')
const os = require('os')


require('dotenv').config();

const app = express();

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
let donates = []
let totalDonates = 0

async function fetchAndProcessDonates() {
    let donations = [];
    async function fetchDonates() {
    let i = 0
    while (true) {
        try {
            i ++;
            let res = await fetch(`https://api.bynogame.com/streamer/donatelist/${API_KEY}?filters=status:1&sort=date:-1&limit=${LIMIT}&page=${i}`,{
                method: 'GET',
                headers: {
                    "Accept": "application/json"
                }
            });
            if (!res.ok ){
                throw new Error(pc.red(`HTTP Hatası; Kod: ${res.status}`));
            };
            let payload = await res.json();
            console.log(pc.green(`[+] {Sayfa ${i} den ${payload.data.size} adet donate çekildi`));
            donations = donations.concat(payload.data.data);
            if (payload.data.size < LIMIT) {
                break;
            };           
        }
    catch (error) {
        console.error(pc.red(`[!] Hata oluştu: ${error.message}`));
        break;
    }}
        return donations;
    };
async function processDonates(donations){
        let filteredDonations = donations;
        if (isDateRangeActive) {
            let startDateObj = new Date(START_DATE);
            startDateObj.setHours(0, 0, 0, 0);// Eğer END_DATE tanımlıysa onu al, tanımlı değilse null/undefined bırak (sınırsız olsun)
            let endDateObj = END_DATE !== 'none' ? new Date(END_DATE) : null;
            if (endDateObj) endDateObj.setHours(23, 59, 59, 999);
            filteredDonations = donations.filter(s => {
                let donateDate = new Date(s.date);// Başlangıç tarihinden büyük/eşit olmalı
                let isAfterStart = donateDate >= startDateObj;
                let isBeforeEnd = endDateObj ? (donateDate <= endDateObj) : true;
                return isAfterStart && isBeforeEnd;
            });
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
            donates.push(donate);
        };
    };

    await processDonates(await fetchDonates());
    if (donates.length > 0) {
        lastDonateID = donates[0].id;
    } else {
        lastDonateID = "Bulunamadı (0 Bağış)";
    };
    console.log(pc.green(`[+] Toplam: ${donates.length} adet donate çekildi ve işlendi!`));
    console.log(pc.yellow(`[!] Son donate ID: ${lastDonateID}`));
    console.log(pc.blue(`[!] Toplam bağış tutarı: ${totalDonates}`));
    };


async function baslat() {
    console.log("Bağışlar çekilmeye başlanıyor...");
    await fetchAndProcessDonates(); // İşlemin bitmesini bekler
    console.log("Tüm bağış çekme işlemleri bitti!");
    console.clear();
    //console.log(donates);
    process.exit(1);
}

baslat();




app.get('/api/status', (req,res) => {
    res.json({
        status: 'online',
        message: 'Nexus Widget API aktif ve çalışıyor!',
        timestrap: new Date()
    });
});


app.listen(PORT,() =>{
    console.log(pc.green(`[+] Nexus Widget ${HOST}:${PORT} üzerinde çalışıyor!`))
})
