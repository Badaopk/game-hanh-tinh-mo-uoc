// Tên file: monopoly-logic.js
// NỘI DUNG ĐẦY ĐỦ VÀ HOÀN CHỈNH

const { boardData } = require('./monopoly-data.js');

const chanceCards = [
    { text: "Ra tù miễn phí. Giữ lá bài này.", action: (p, s) => { p.getOutOfJailFreeCards++; addEventLog(s, `${p.name} nhận được thẻ "Ra tù miễn phí".`); }},
    { text: "Tiến đến ô Bắt Đầu. Nhận $200.", action: (p, s) => { p.position = 0; p.money += 200; addEventLog(s, `${p.name} tiến về ô Bắt Đầu và nhận $200.`); }},
    { text: "Vào tù ngay lập tức!", action: (p, s) => { goToJail(p, s); }},
    { text: "Ngân hàng trả bạn cổ tức $50.", action: (p, s) => { p.money += 50; addEventLog(s, `${p.name} nhận được $50 tiền cổ tức.`); }},
    { text: "Sửa chữa nhà cửa, trả $25 cho mỗi ngôi nhà và $100 cho mỗi khách sạn.", action: (p, s) => { const cost = countPlayerBuildings(p, s); p.money -= (cost.houses * 25 + cost.hotels * 100); addEventLog(s, `${p.name} phải trả tiền sửa chữa tài sản.`); checkBankruptcy(p, s); }},
    { text: "Bạn đã thắng giải ô chữ, nhận $100.", action: (p, s) => { p.money += 100; addEventLog(s, `${p.name} thắng giải ô chữ và nhận $100.`); }},
];

const communityChestCards = [
    { text: "Được hưởng gia tài, nhận $100.", action: (p, s) => { p.money += 100; addEventLog(s, `${p.name} được hưởng gia tài $100.`); }},
    { text: "Phí khám bệnh, trả $50.", action: (p, s) => { p.money -= 50; addEventLog(s, `${p.name} phải trả $50 phí khám bệnh.`); checkBankruptcy(p, s); }},
    { text: "Quỹ tiết kiệm đáo hạn, nhận $200.", action: (p, s) => { p.money += 200; addEventLog(s, `${p.name} nhận $200 từ quỹ tiết kiệm.`); }},
    { text: "Vào tù ngay lập tức!", action: (p, s) => { goToJail(p, s); }},
    { text: "Hôm nay là sinh nhật bạn, mỗi người chơi tặng bạn $10.", action: (p, s) => {
        let totalGain = 0;
        s.players.forEach((otherPlayer, index) => {
            if (index !== s.players.indexOf(p) && otherPlayer.active) {
                otherPlayer.money -= 10;
                totalGain += 10;
                checkBankruptcy(otherPlayer, s);
            }
        });
        p.money += totalGain;
        addEventLog(s, `${p.name} nhận được quà sinh nhật $${totalGain} từ mọi người.`);
    }},
];

function createInitialState(players, roomName) {
    return {
        type: 'monopoly', roomName,
        players: players.map((p, index) => ({
            socketId: p.id, id: `p${index}`, name: p.name, money: 1500,
            position: 0, inJail: 0, getOutOfJailFreeCards: 0, active: true,
            doublesCount: 0
        })),
        board: boardData.map(() => ({ 
            owner: undefined, 
            houses: 0, 
            mortgaged: false
        })),
        currentPlayerIndex: 0,
        eventLog: []
    };
}

function addEventLog(state, message) {
    state.eventLog.unshift(message);
    if (state.eventLog.length > 15) state.eventLog.pop();
}

function goToJail(player, state) {
    player.position = 10;
    player.inJail = 1;
    player.doublesCount = 0;
    addEventLog(state, `${player.name} đã bị vào tù!`);
}

function countPlayerBuildings(player, state) {
    let houseCount = 0;
    let hotelCount = 0;
    const playerIndex = state.players.indexOf(player);
    state.board.forEach((prop, index) => {
        if(prop.owner === playerIndex && boardData[index].houseCost) {
            if (prop.houses === 5) {
                hotelCount++;
            } else {
                houseCount += prop.houses;
            }
        }
    });
    return { houses: houseCount, hotels: hotelCount };
}

function checkBankruptcy(player, state) {
    if (player.money < 0) {
        addEventLog(state, `-----------------`);
        addEventLog(state, `${player.name} đã phá sản!`);
        addEventLog(state, `-----------------`);
        player.active = false;
        const playerIndex = state.players.indexOf(player);
        state.board.forEach(prop => {
            if (prop.owner === playerIndex) {
                prop.owner = undefined;
                prop.houses = 0;
                prop.mortgaged = false;
            }
        });
        return true;
    }
    return false;
}

function drawCard(type, state) {
    const player = state.players[state.currentPlayerIndex];
    const cards = type === 'chance' ? chanceCards : communityChestCards;
    const card = cards[Math.floor(Math.random() * cards.length)];
    
    addEventLog(state, `${player.name} rút thẻ ${type === 'chance' ? 'Cơ Hội' : 'Khí Vận'}: "${card.text}"`);
    card.action(player, state);
    
    return card;
}

function endTurn(state) {
    state.players[state.currentPlayerIndex].doublesCount = 0;

    const activePlayers = state.players.filter(p => p.active);
    if (activePlayers.length <= 1) {
        const winnerName = activePlayers.length === 1 ? activePlayers[0].name : "Không có ai";
        addEventLog(state, `Trò chơi kết thúc! ${winnerName} là người chiến thắng!`);
        return { winner: winnerName };
    }
    
    do {
        state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
    } while (!state.players[state.currentPlayerIndex].active);
    
    addEventLog(state, `Đến lượt của ${state.players[state.currentPlayerIndex].name}.`);
    return null;
}

function calculateRent(position, state, rollTotal = 0) {
    const propertyState = state.board[position];
    if (propertyState.owner === undefined || propertyState.mortgaged) return 0;

    const land = boardData[position];
    const ownerIndex = propertyState.owner;

    if (!state.players[ownerIndex].active) return 0;

    if (land.type === 'utility') {
        const ownedUtilities = state.board.filter((p, i) => p.owner === ownerIndex && boardData[i].type === 'utility').length;
        return (ownedUtilities === 1 ? 4 : 10) * rollTotal;
    }
    if (land.type === 'railroad') {
         const ownedRailroads = state.board.filter((p, i) => p.owner === ownerIndex && boardData[i].type === 'railroad').length;
         return 25 * Math.pow(2, ownedRailroads - 1);
    }
    
    let rent = Math.floor(land.price * 0.1);
    if (propertyState.houses > 0) {
        const rentTiers = [0.1, 0.5, 1.2, 2.5, 3.5, 5.0];
        rent = Math.floor(land.price * rentTiers[propertyState.houses]);
    } else {
        const propertiesInGroup = boardData.map((p, i) => ({...p, index: i})).filter(p => p.color === land.color);
        const ownsAll = propertiesInGroup.every(p => state.board[p.index].owner === ownerIndex);
        if (ownsAll) {
            rent *= 2;
        }
    }
    return rent;
}

module.exports = {
    createInitialState,
    addEventLog,
    goToJail,
    checkBankruptcy,
    drawCard,
    endTurn,
    calculateRent
};