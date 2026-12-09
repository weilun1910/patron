---
kind: repo
title: mnist-mlp-numpy
url: null
trust: verified
meta: { "languages": { "Python": 64, "Jupyter Notebook": 36 }, "studentCommits": 23, "totalCommits": 23, "commitShare": 1.0, "stars": 2 }
---

# mnist-mlp-numpy

A small neural network for MNIST digit classification written with just numpy, no PyTorch. It started as a problem set for my intro machine learning class in spring 2026. After the pset was graded I spent a weekend seeing how much further I could push it.

It is not a library and it's not optimized. It's mostly here so I remember how backprop works.

## Results

All numbers are on the standard 10,000-image MNIST test set, single run, seed 0.

| setup | test accuracy |
|---|---|
| 784-128-10, ReLU, plain SGD, lr 0.1, batch 64, 20 epochs (the pset version) | 97.1% |
| same, plus momentum 0.9 | 97.6% |
| 784-256-128-10, momentum | 97.4% |

The deeper version wasn't better. I think it needs a lower learning rate or more epochs, but I didn't do a proper sweep, so I don't really know. I only ran each config once, so the 0.2 point differences might just be noise.

Training the pset version takes about 3 minutes on my laptop (M2 MacBook Air, CPU).

## Run it

```bash
pip install numpy matplotlib
python train.py
```

`train.py` downloads MNIST into `data/` the first time. Hyperparameters are constants at the top of `train.py`. Change them there.

## Files

- `model.py`: the network. Forward pass, backward pass and a softmax cross-entropy loss.
- `train.py`: data loading, mini-batching, the training loop, prints accuracy each epoch.
- `gradcheck.py`: numerical gradient check against the analytic gradients.
- `explore.ipynb`: loss curves and a grid of misclassified digits. Messy.

## Things I learned

- Writing the backward pass by hand is where it actually clicked for me. I had the chain rule on paper, but turning it into matrix shapes took a while.
- The gradient check caught a real bug. I forgot to divide the weight gradient by the batch size, so the effective learning rate was 64 times too big and loss went to NaN after a few hundred steps.
- Initialization matters more than I expected. With weights drawn from a standard normal the network barely trained. He initialization fixed it immediately.
- Most of the misclassified digits in the notebook are ones I'd get wrong too, like 4s that look like 9s.

## Known issues

- No tests besides `gradcheck.py`.
- Hyperparameters are hardcoded. There's no config file or CLI.
- The notebook has stale outputs from an older version of the model. Rerun it before trusting any plot.
- The original download URL broke once in March, so I hardcoded a mirror. If that mirror goes down, `train.py` will crash with a not-very-helpful error.
- Everything is in float64. It would be faster in float32, I just haven't changed it.

## Changelog

- **2026-03-02** Pset version. Everything after this was not graded.
- **2026-03-07** Added momentum and loss curve plots.
- **2026-03-08** Tried a second hidden layer.
- **2026-03-14** Switched to He initialization, added `gradcheck.py`.
- **2026-04-20** Cleaned up this README.

## Maybe later

- Try Adam and compare against momentum properly, with more than one seed.
- Dropout.
- Rewrite it in PyTorch and check that I get the same numbers.
