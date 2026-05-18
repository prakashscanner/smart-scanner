const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const app = express();
const port = process.env.PORT || 3000;

const upload = multer({ dest: 'uploads/' });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('.')); 

app.post('/process-document', upload.array('documents', 6), async (req, res) => {
    try {
        const files = req.files;
        const actionType = req.body.actionType || 'document'; 
        const format = req.body.format || 'JPG';
        const sizeTarget = parseInt(req.body.sizeTarget) || 400;
        const bgColor = req.body.bgColor || '#3498db'; 

        if (!files || files.length === 0) {
            return res.status(400).send('No files uploaded.');
        }

        let outputBuffer;

        // ==========================================
        // FEATURE 1: AUTOMATIC DOCUMENT SCANNING
        // ==========================================
        if (actionType === 'document') {
            let processedImages = [];

            for (const file of files) {
                let img = sharp(file.path);
                const metadata = await img.metadata();

                // Text Enhancement (Darkens blurry text, whitens background)
                img = img.normalize().modulate({ contrast: 1.25, brightness: 1.05 });

                // Smart Crop Boundary Detection
                img = img.trim({ background: '#ffffff', threshold: 15 });

                const processedBuf = await img.toBuffer();
                processedImages.push({ buffer: processedBuf, width: metadata.width, height: metadata.height });
            }

            if (processedImages.length === 2) {
                // Passbook / IDs Layout (Side-by-Side Horizontal Stitch)
                const targetHeight = 800;
                const img1 = sharp(processedImages[0].buffer).resize({ height: targetHeight });
                const img2 = sharp(processedImages[1].buffer).resize({ height: targetHeight });

                const m1 = await img1.metadata();
                const m2 = await img2.metadata();

                const canvasWidth = m1.width + m2.width + 60;
                const canvasHeight = targetHeight + 40;

                outputBuffer = await sharp({
                    create: { width: canvasWidth, height: canvasHeight, channels: 3, background: '#ffffff' }
                })
                .composite([
                    { input: await img1.toBuffer(), top: 20, left: 20 },
                    { input: await img2.toBuffer(), top: 20, left: m1.width + 40 }
                ])
                .toBuffer();

            } else {
                // Large Documents / A4 / Single Views
                const currentImg = processedImages[0];
                if (currentImg.height > currentImg.width * 1.15) {
                    // Fits perfectly on A4 Page Sheet Template
                    outputBuffer = await sharp(currentImg.buffer)
                        .resize({ width: 1240, height: 1754, fit: 'contain', background: '#ffffff' })
                        .toBuffer();
                } else {
                    // Small horizontal account view
                    outputBuffer = await sharp(currentImg.buffer)
                        .resize({ width: 1200 })
                        .extend({ top: 30, bottom: 30, left: 30, right: 30, background: '#ffffff' })
                        .toBuffer();
                }
            }
        } 
        // ==========================================
        // FEATURE 2: 1-CLICK PASSPORT PHOTO MAKER
        // ==========================================
        else if (actionType === 'passport') {
            const basePhoto = await sharp(files[0].path)
                .resize({ width: 350, height: 450, fit: 'cover' })
                .normalize()
                .toBuffer();

            const singlePassport = await sharp({
                create: { width: 350, height: 450, channels: 3, background: bgColor }
            })
            .composite([{ input: basePhoto, blend: 'over' }])
            .toBuffer();

            // Renders 6 Portrait Prints Sheet Grid (2x3 Layout)
            outputBuffer = await sharp({
                create: { width: 1150, height: 1000, channels: 3, background: '#ffffff' }
            })
            .composite([
                { input: singlePassport, top: 40, left: 40 },
                { input: singlePassport, top: 40, left: 410 },
                { input: singlePassport, top: 40, left: 780 },
                { input: singlePassport, top: 510, left: 40 },
                { input: singlePassport, top: 510, left: 410 },
                { input: singlePassport, top: 510, left: 780 }
            ])
            .toBuffer();
        }

        let finalQuality = 85;
        if (sizeTarget === 20) finalQuality = 25;
        else if (sizeTarget === 400) finalQuality = 65;
        else if (sizeTarget === 500) finalQuality = 75;
        else if (sizeTarget === 800) finalQuality = 85;
        else if (sizeTarget === 1500) finalQuality = 95;

        if (format.toUpperCase() === 'PDF') {
            res.setHeader('Content-Type', 'application/pdf');
            const pdfBuffer = await sharp(outputBuffer).jpeg({ quality: finalQuality }).toBuffer();
            return res.send(pdfBuffer);
        } else {
            res.setHeader('Content-Type', 'image/jpeg');
            const jpgBuffer = await sharp(outputBuffer).jpeg({ quality: finalQuality }).toBuffer();
            return res.send(jpgBuffer);
        }

    } catch (error) {
        console.error(error);
        res.status(500).send('Server Processing Error');
    } finally {
        if (req.files) {
            req.files.forEach(file => fs.unlink(file.path, () => {}));
        }
    }
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(port, () => {
    console.log(`Server launched on port ${port}`);
});
              
