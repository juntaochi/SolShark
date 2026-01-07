#!/bin/bash
set -e

echo "🦈 SolShark Hackathon Setup Script"
echo "========================================="

# 1. Check/Install Rust
if ! command -v rustc &> /dev/null; then
    echo "Installing Rust..."
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
    source $HOME/.cargo/env
else
    echo "✅ Rust is already installed"
fi

# 2. Check/Install Solana CLI
if ! command -v solana &> /dev/null; then
    echo "Installing Solana CLI (v1.18.26)..."
    # Try official installer first
    if sh -c "$(curl -sSfL https://release.solana.com/v1.18.26/install)" 2>/dev/null; then
        echo "✅ Installed via official script"
    else
        echo "⚠️ Official installer failed. Trying GitHub Release fallback..."
        mkdir -p /tmp/solana-install
        curl -L -o /tmp/solana-install/solana-release.tar.bz2 https://github.com/solana-labs/solana/releases/download/v1.18.26/solana-release-aarch64-apple-darwin.tar.bz2
        
        # Install to standard location
        mkdir -p $HOME/.local/share/solana/install/active_release
        tar jxf /tmp/solana-install/solana-release.tar.bz2 -C /tmp/solana-install
        cp -r /tmp/solana-install/solana-release/* $HOME/.local/share/solana/install/active_release/
        
        export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
        rm -rf /tmp/solana-install
        
        # Add to path permanently if not there
        if ! grep -q "solana/install/active_release/bin" "$HOME/.zshrc"; then
            echo 'export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"' >> $HOME/.zshrc
        fi
        echo "✅ Installed via GitHub fallback"
    fi
else
    echo "✅ Solana CLI is already installed"
fi

# 3. Check/Install Anchor (AVM)
if ! command -v avm &> /dev/null; then
    echo "Installing Anchor Version Manager (AVM)..."
    cargo install --git https://github.com/coral-xyz/anchor avm --locked --force
    avm install latest
    avm use latest
else
    echo "✅ Anchor (AVM) is already installed"
fi

# 4. Check/Install Yarn
if ! command -v yarn &> /dev/null; then
    echo "Installing Yarn..."
    npm install -g yarn
else
    echo "✅ Yarn is already installed"
fi

echo ""
echo "🎉 Environment Setup Complete!"
echo "Run 'source ~/.cargo/env' and restart your terminal to ensure paths are updated."
echo "Then, run: 'anchor init on_chain_poker' to start the project."
