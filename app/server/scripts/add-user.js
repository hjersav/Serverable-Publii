'use strict';

/**
 * Usage: node server/scripts/add-user.js <username> [password]
 * If the password is omitted it is read from stdin (with a confirmation).
 */
process.chdir(require('path').join(__dirname, '..')); // keep relative paths predictable

const readline = require('readline');
const auth = require('../auth.js');

async function readSecret (prompt) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise(resolve => {
        rl.question(prompt, answer => {
            rl.close();
            resolve(answer);
        });
    });
}

async function main () {
    const username = process.argv[2];
    let password = process.argv[3];

    if (!username) {
        console.error('Usage: node server/scripts/add-user.js <username> [password]');
        process.exit(1);
    }
    if (!password) password = await readSecret('Password: ');
    if (!password) {
        console.error('No password provided');
        process.exit(1);
    }

    try {
        const count = auth.addUser(username, password);
        console.log('Added user "' + username + '" (' + count + ' user(s) total)');
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
}

main();
