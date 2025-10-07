const { PDFDocument, rgb, layoutMultilineText } = require("pdf-lib");
const AWS = require("aws-sdk");
AWS.config.update({
  accessKeyId: process.env.S3_ACCESS_KEY,
  secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  region: process.env.S3_BUCKET_REGION,
});
const s3 = new AWS.S3();

const editPdf = async (pdfData, fileUrl) => {
  try {
    let bucketName = process.env.S3_BUCKET;
    if (!pdfData || !fileUrl) {
      throw new Error("PdfData and fileUrl is required");
    }
    const params = {
      Bucket: process.env.S3_BUCKET,
      Key: fileUrl,
    };
    const data = await s3.getObject(params).promise();
    const pdfDoc = await PDFDocument.load(data.Body);
    const font = await pdfDoc.embedFont("Helvetica-Bold");
    const [lastPage] = pdfDoc.getPages().slice(-1); // Get the last page
    const { width, height } = lastPage.getSize();
    const fontSize = width / 40;
    const lineHeight = 1.5 * fontSize;
    const formattedData = [];

    // Format the dynamic data as a list
    for (const key in pdfData) {
      if (Object.hasOwnProperty.call(pdfData, key)) {
        formattedData.push(`${key}: ${pdfData[key]}`);
      }
    }
    let text = formattedData.join("\n");
    let maxLineLength = Math.floor(width / 10);
    let newText = await formatTextWrap(text, maxLineLength);
    newText = newText.replace("Date", "\n Date");
    const multiText = layoutMultilineText(newText, {
      alignment: "centre",
      font: font,
      fontSize: fontSize,
      lineHeight: lineHeight,
      bounds: { width: width - 10, height: height - 10 },
    });
    let currentY = height - fontSize - 5;
    const newPage = pdfDoc.addPage([width, height]);
    for (let i = 0; i < multiText.lines.length; i++) {
      newPage.drawText(`${multiText.lines[i].text}`, {
        x: width * 0.05,
        y: currentY,
        size: fontSize,
        maxWidth: width - 10,
        color: rgb(0, 0, 0),
        font: font,
      });
      currentY = currentY - lineHeight;
    }

    const updatedPdfBytes = await pdfDoc.save();
    const timestamp = new Date().getTime();
    const randomString = Math.random().toString(36).substring(2, 15);
    const fileKey = `wavierDocument/${randomString}${timestamp}.pdf`;
    const updatedParams = {
      Bucket: process.env.S3_BUCKET,
      Key: fileKey,
      Body: updatedPdfBytes,
      ContentType: "application/pdf",
      Region: process.env.S3_BUCKET_REGION,
    };
    const fileBuffer = Buffer.from(updatedParams.Body);
    const bukketParams = {
      Bucket: process.env.S3_BUCKET,
      Key: fileKey,
      Body: fileBuffer, // Convert the Uint8Array to a Buffer
      ContentType: "application/pdf",
      Region: process.env.S3_BUCKET_REGION,
      ContentDisposition: "inline",
    };
    await s3.upload(bukketParams).promise();
    const s3BaseUrl = `https://${bucketName}.s3.${process.env.S3_BUCKET_REGION}.amazonaws.com/`;
    const updatedPdfURL = s3BaseUrl + fileKey;
    return updatedPdfURL;
  } catch (err) {
    return err;
  }
};

const formatTextWrap = (text, maxLineLength) => {
  const words = text.replace(/[\r\n]+/g, " ").split(" ");
  let lineLength = 0;

  return words.reduce((result, word) => {
    if (lineLength + word.length >= maxLineLength) {
      lineLength = word.length;
      return result + `\n${word}`;
    } else {
      lineLength += word.length + (result ? 1 : 0);
      return result ? result + ` ${word}` : `${word}`;
    }
  }, "");
};

module.exports = { editPdf };
