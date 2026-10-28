import ray
from ray import air, tune
from ray.rllib.algorithms.ppo import PPOConfig
from ray.rllib.models import ModelCatalog
import gymnasium as gym

# Kirlia environment and model
from kirlia.env import KirliaEnv
from kirlia.rllib_model import KirliaRLlibModel

def env_creator(env_config):
    return KirliaEnv(config=env_config)

def train():
    ray.init(ignore_reinit_error=True)
    
    # Register Environment
    tune.register_env("kirlia_env", env_creator)
    
    # Register Custom Model
    ModelCatalog.register_custom_model("kirlia_model", KirliaRLlibModel)
    
    config = (
        PPOConfig()
        .environment(env="kirlia_env")
        .framework("torch")
        .training(
            model={
                "custom_model": "kirlia_model",
                "custom_model_config": {},
            },
            train_batch_size=128,
            minibatch_size=32,
            num_epochs=3,
        )
        .env_runners(num_env_runners=1) # Set to 0 for debugging, 1+ for parallel
        .resources(num_gpus=0)
        .api_stack(enable_rl_module_and_learner=False, enable_env_runner_and_connector_v2=False)
    )
    
    # Build the algorithm
    algo = config.build_algo()
    
    print("Training started...")
    # Run a couple of iterations for testing
    for i in range(2):
        result = algo.train()
        reward_mean = result.get('env_runners', {}).get('episode_reward_mean', 'N/A')
        print(f"Iteration {i}: reward={reward_mean}")
    
    algo.stop()
    ray.shutdown()
    print("Training finished.")

if __name__ == "__main__":
    train()
