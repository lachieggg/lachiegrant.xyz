const path = require('path');
const Dotenv = require('dotenv-webpack');

module.exports = {
    mode: 'production',
    entry: {
        'home': './src/js/home.js',
	'index':'./src/js/index.js'
    },
    output: {
        filename: '[name].js',
        path: path.resolve(__dirname, 'public/js/generated'),
    },
    plugins: [
        // DOTENV_PATH lets the e2e suite build from its own settings (test/e2e/app.env).
        new Dotenv({ path: process.env.DOTENV_PATH || './.env' })
    ]
};
