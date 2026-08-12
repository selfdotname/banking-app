const express = require('express')
const {MongoClient, ObjectId} = require('mongodb')
const { encrypt, decrypt } = require('./lib')
const cookieParser = require('cookie-parser')
const Pusher = require('pusher')
const { config } = require('dotenv')
const path = require('path')

config({path: path.join(process.cwd(), '.env'), quiet: true})

const app = express()
const client = new MongoClient(process.env.MONGO_URL) //  hide this is production
const encSecret = process.env.ENC_SECRET // hide this in production
const pusher = new Pusher({
    appId: "2184068",
    key: "0255b92a31b0102b95dc",
    secret: process.env.PUSHER_SECRET,
    cluster: "eu",
    useTLS: true
}) // hide in production

client.connect()
    .then(function() {
        const users = client.db('BankingApp').collection('Users')
        
        app.set('view engine', 'ejs')
        app.use(cookieParser())
        app.use(express.urlencoded({extended: true}))
        app.use(express.static('public'))
        
        app.get('/', function(req, res) {
            const token = req.cookies.session
            if(!token) {
                users.insertOne({balance: 10_000.00})
                    .then(async function({insertedId}) {
                        const uid = insertedId.toHexString()
                        const json = JSON.stringify({uid})
                        const token = encrypt(json, encSecret)
                        res.cookie('session', token, {
                            maxAge: 1000 * 60 * 60 * 24 * 7,
                            httpOnly: true
                        })
                        // notify admin dash
                        pusher.trigger(
                            'banking-app',
                            'update-total-balance',
                            await getAllBalance()
                        )
                        return res.redirect('/dashboard?uid=' + uid)
                    })
            } else {
                const jsonStr = decrypt(token, encSecret)
                const {uid} = JSON.parse(jsonStr)
                return res.redirect('/dashboard?uid=' + uid) 
            }
        })
        app.get('/dashboard', function(req, res) {
            const {uid} = req.query
            const token = req.cookies.session
            if (!token) return res.redirect('/') // must be a user to be here

            if (!uid || !/^[A-Za-z0-9]{24}$/.test(uid)) {
                    
                const jsonStr = decrypt(token, encSecret)
                const {uid} = JSON.parse(jsonStr)
                users.findOne({_id: new ObjectId(uid)})
                    .then(function(user) {
                        // console.log(user)
                        return res.render('dashboard', {user})
                    })
            } else {
                users.findOne({_id: new ObjectId(uid)})
                    .then(function(user) {
                        // console.log(user)
                        res.render('dashboard', {user})
                    })
            }
        })
        app.get('/transfer', function(req, res) {
            const token = req.cookies.session
            if (!token) return res.redirect('/') // must be a user to be here
            
            const {error} = req.query
            const jsonStr = decrypt(token, encSecret)
            const {uid} = JSON.parse(jsonStr)                
            users.findOne({_id: new ObjectId(uid)})
                .then(function(user) {
                    res.render('transfer-form.ejs', {user, error})
                })
        })
        app.post('/transfer', function(req, res) {
            const token = req.cookies.session
            if (!token) return res.redirect('/') // must be a user to be here

            const {ruid, amount} = req.body // form validate
            if (!amount || !/^[0-9]+$/.test(amount) || 
            !ruid || !/^[A-Za-z0-9]{24}$/.test(ruid)) 
                return res.redirect('/transfer?error=' + 'invalid input')

            const jsonStr = decrypt(token, encSecret)
            const {uid} = JSON.parse(jsonStr)                
            users.findOne({_id: new ObjectId(uid)})
                .then(async function(user) {
                    if(amount <= user.balance) {
                        await users.updateOne({_id: new ObjectId(uid)}, {$inc: {balance: -Number(amount)}})
                        await users.updateOne({_id: new ObjectId(ruid)}, {$inc: {balance: Number(amount)}})
                        res.redirect('/transfer')
                    } else {
                        res.redirect('/transfer?error=' + 'insufficient balance')
                    }
                })
        })
        app.get('/admin', async function(req, res) {
            const total = await getAllBalance()
            return res.render('admin', {total: total ? total : 0})
        })

        app.listen(80, function() {
            console.log('http://localhost')
        })
        
        async function getAllBalance() {
            const result = await users.aggregate([
                {
                    $group: {
                        _id: null,
                        total: {$sum: '$balance'}
                    }
                }
            ]).toArray()
            return result[0]?.total
        }

    })