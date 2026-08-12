// import Pusher from "pusher-js"; // comment this to avoid errors

const pusher = new Pusher('0255b92a31b0102b95dc', {cluster: 'eu'})

const channel = pusher.subscribe('banking-app')
channel.bind('update-total-balance', function(data) {
    document.querySelector('.total-balance').innerHTML = `${data ? data.toLocaleString() : 0}`
})

window.addEventListener('pagehide', function() {
    pusher.unbind('update-total-balance')
    channel.unsubscribe()
    pusher.disconnect()
})