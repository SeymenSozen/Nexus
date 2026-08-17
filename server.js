const express = require('express');
const cors = require('cors');
const pc = require('picocolors')
const os = require('os')


require('dotenv').config();

const app = express();
const HOST = process.env.HOST || os.hostname();
const PORT = process.env.PORT || 5000;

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