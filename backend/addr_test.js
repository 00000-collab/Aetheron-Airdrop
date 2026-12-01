const { ethers } = require('ethers');
console.log('isAddress 0x88D50dd090C8A7003ef4826235385ccAb5363E0df', ethers.isAddress('0x88D50dd090C8A7003ef4826235385ccAb5363E0df'));
console.log('isAddress zero', ethers.isAddress('0x0000000000000000000000000000000000000000'));
