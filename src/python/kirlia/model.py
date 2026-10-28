import torch
import torch.nn as nn

class TransformerActorCritic(nn.Module):
    def __init__(self, obs_dim=190, d_model=128, nhead=4, num_layers=2, num_actions=10):
        super().__init__()
        
        # Simple embedding for the 1D observation vector
        self.embedding = nn.Linear(obs_dim, d_model)
        
        # Transformer encoder
        encoder_layer = nn.TransformerEncoderLayer(d_model=d_model, nhead=nhead, batch_first=True)
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)
        
        # Actor head (policy)
        self.actor = nn.Sequential(
            nn.Linear(d_model, 64),
            nn.ReLU(),
            nn.Linear(64, num_actions)
        )
        
        # Critic head (value)
        self.critic = nn.Sequential(
            nn.Linear(d_model, 64),
            nn.ReLU(),
            nn.Linear(64, 1)
        )

    def forward(self, obs):
        # Handle 1D (unbatched) or 2D (batched) inputs
        if obs.dim() == 1:
            obs = obs.unsqueeze(0)  # Add batch dimension
            
        # Add sequence dimension for transformer (batch, seq_len=1, d_model)
        x = self.embedding(obs).unsqueeze(1)
        
        # Pass through transformer
        x = self.transformer(x)
        
        # Remove sequence dimension (batch, d_model)
        x = x.squeeze(1)
        
        # Get policy logits and value
        logits = self.actor(x)
        value = self.critic(x)
        
        return logits, value
